// backend/src/modules/project-life/project-journal.service.ts
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : JOURNAL D'AVANCEMENT d'un projet (actualités datées, avec
//   pourcentage d'avancement et photos). Réutilise les tables EXISTANTES `project_updates` et
//   `project_update_attachments` (jusqu'ici inutilisées) : aucune migration.
//   • lecture : tout utilisateur voyant le projet ; un membre ne voit que les actualités PUBLIÉES ;
//   • écriture : administrateurs (affectation `canManageProjects`) et responsable du projet ;
//   • l'avancement du projet = dernier % publié (voir project-progress.service.ts) ;
//   • photos : fichiers images de l'association, envoyés par l'auteur (même règle que les relevés de suivi),
//     plafond MAX_PHOTOS ;
//   • notification optionnelle (`notifyMembers`) aux membres de l'antenne, par lots, hors chemin de réponse ;
//     coupe-circuit PROJECT_LIFE_NOTIFICATIONS_ENABLED=false.
//
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { AuditAction, NotificationType, Prisma, UserRole, UserStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { ProjectAccessService } from './project-access.service';
import { cleanText, progressPatch } from './project-life-policy';

const MAX_PHOTOS = 6;
const NOTIFY_BATCH = 25;

@Injectable()
export class ProjectJournalService {
  private readonly logger = new Logger(ProjectJournalService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  private async logAudit(user: AuthUser, entityId: string, details: Record<string, string | number | boolean | null>) {
    if (!this.audit) return;
    try {
      await this.audit.log({
        associationId: user.associationId,
        actorUserId: user.id,
        action: AuditAction.UPDATE_PROJECT,
        entity: 'ProjectUpdate',
        entityId,
        details,
      });
    } catch (err) {
      this.logger.warn(`Audit journal non enregistré : ${(err as Error)?.message ?? err}`);
    }
  }

  private shape(u: {
    id: string;
    projectId: string;
    title: string | null;
    body: string;
    progressPercent: number | null;
    published: boolean;
    publishedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    author: { id: string; firstName: string | null; lastName: string | null };
    attachments: Array<{ id: string; caption: string | null; file: { id: string; url: string | null; mimeType: string; originalFilename: string } }>;
  }) {
    return {
      id: u.id,
      projectId: u.projectId,
      title: u.title,
      body: u.body,
      progressPercent: u.progressPercent,
      published: u.published,
      publishedAt: u.publishedAt ? u.publishedAt.toISOString() : null,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
      author: { id: u.author.id, name: [u.author.firstName, u.author.lastName].filter(Boolean).join(' ') || 'Membre' },
      photos: u.attachments.map((a) => ({
        id: a.file.id,
        url: a.file.url,
        caption: a.caption,
        mimeType: a.file.mimeType,
        name: a.file.originalFilename,
      })),
    };
  }

  private readonly include = {
    author: { select: { id: true, firstName: true, lastName: true } },
    attachments: {
      orderBy: { sortOrder: 'asc' as const },
      select: { id: true, caption: true, file: { select: { id: true, url: true, mimeType: true, originalFilename: true } } },
    },
  } satisfies Prisma.ProjectUpdateInclude;

  // ─── Lecture ───────────────────────────────────────────────────────────────

  async list(user: AuthUser, projectId: string, limitRaw?: number) {
    const project = await this.access.loadVisible(user, projectId);
    const limit = Math.min(Math.max(Number(limitRaw) || 30, 1), 100);
    // Un membre simple ne voit que le publié ; un admin (et le responsable) voient aussi les brouillons.
    const sees = this.access.isAdmin(user) || project.managerUserId === user.id;
    const rows = await this.prisma.projectUpdate.findMany({
      where: { projectId, ...(sees ? {} : { published: true }) },
      orderBy: [{ createdAt: 'desc' }],
      take: limit,
      include: this.include,
    });
    return rows.map((r) => this.shape(r));
  }

  // ─── Photos ────────────────────────────────────────────────────────────────

  private async validatePhotos(user: AuthUser, raw: unknown, updateId?: string): Promise<string[] | undefined> {
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw)) throw new BadRequestException('photoIds doit être une liste.');
    const ids = Array.from(new Set(raw.filter((x): x is string => typeof x === 'string' && !!x)));
    if (ids.length > MAX_PHOTOS) throw new BadRequestException(`${MAX_PHOTOS} photos maximum par actualité.`);
    if (ids.length === 0) return [];

    const [assets, attached] = await Promise.all([
      this.prisma.fileAsset.findMany({
        where: { id: { in: ids }, associationId: user.associationId, deletedAt: null, mimeType: { startsWith: 'image/' } },
        select: { id: true, uploadedByUserId: true },
      }),
      updateId
        ? this.prisma.projectUpdateAttachment.findMany({ where: { projectUpdateId: updateId, fileId: { in: ids } }, select: { fileId: true } })
        : Promise.resolve([] as Array<{ fileId: string }>),
    ]);
    const already = new Set(attached.map((a) => a.fileId));
    const allowed = new Set(assets.filter((a) => a.uploadedByUserId === user.id || already.has(a.id)).map((a) => a.id));
    const bad = ids.filter((id) => !allowed.has(id));
    if (bad.length) throw new BadRequestException('Une ou plusieurs photos sont introuvables ou ne vous appartiennent pas.');
    return ids;
  }

  // ─── Écriture ──────────────────────────────────────────────────────────────

  async create(user: AuthUser, projectId: string, body: Record<string, unknown>) {
    const project = await this.access.loadManageable(user, projectId, { allowManager: true });
    this.access.assertWritable(project);

    const text = cleanText(body.body, "Le texte de l'actualité", { required: true, max: 5000 }) as string;
    const title = cleanText(body.title, 'Le titre', { max: 160 }) ?? null;
    const progress = progressPatch(body.progressPercent) ?? null;
    const published = body.published === undefined ? true : body.published === true;
    const photoIds = (await this.validatePhotos(user, body.photoIds)) ?? [];
    const now = new Date();

    const created = await this.prisma.projectUpdate.create({
      data: {
        projectId,
        authorUserId: user.id,
        title,
        body: text,
        progressPercent: progress,
        published,
        publishedAt: published ? now : null,
        attachments: { create: photoIds.map((fileId, i) => ({ fileId, sortOrder: i })) },
      },
      include: this.include,
    });

    await this.logAudit(user, created.id, { action: 'JOURNAL_CREATE', projectId, published, progress });
    if (published && body.notifyMembers === true) {
      void this.notifyMembers(project, created.title ?? text.slice(0, 80)).catch((e) =>
        this.logger.warn(`Notification journal non envoyée : ${(e as Error)?.message ?? e}`),
      );
    }
    return this.shape(created);
  }

  async update(user: AuthUser, updateId: string, body: Record<string, unknown>) {
    const existing = await this.prisma.projectUpdate.findFirst({
      where: { id: updateId, project: { associationId: user.associationId } },
      select: { id: true, projectId: true, published: true, publishedAt: true },
    });
    if (!existing) throw new NotFoundException('Actualité introuvable.');
    const project = await this.access.loadManageable(user, existing.projectId, { allowManager: true });
    this.access.assertWritable(project);

    const data: Prisma.ProjectUpdateUpdateInput = {};
    const title = cleanText(body.title, 'Le titre', { max: 160 });
    if (title !== undefined) data.title = title;
    if (body.body !== undefined) data.body = cleanText(body.body, "Le texte de l'actualité", { required: true, max: 5000 }) as string;
    const progress = progressPatch(body.progressPercent);
    if (progress !== undefined) data.progressPercent = progress;
    if (body.published !== undefined) {
      const published = body.published === true;
      data.published = published;
      if (published && !existing.publishedAt) data.publishedAt = new Date();
    }
    const photoIds = await this.validatePhotos(user, body.photoIds, updateId);

    const updated = await this.prisma.$transaction(async (tx) => {
      if (photoIds !== undefined) {
        await tx.projectUpdateAttachment.deleteMany({ where: { projectUpdateId: updateId } });
        if (photoIds.length) {
          await tx.projectUpdateAttachment.createMany({ data: photoIds.map((fileId, i) => ({ projectUpdateId: updateId, fileId, sortOrder: i })) });
        }
      }
      return tx.projectUpdate.update({ where: { id: updateId }, data, include: this.include });
    });

    await this.logAudit(user, updateId, { action: 'JOURNAL_UPDATE', projectId: existing.projectId });
    return this.shape(updated);
  }

  async remove(user: AuthUser, updateId: string) {
    const existing = await this.prisma.projectUpdate.findFirst({
      where: { id: updateId, project: { associationId: user.associationId } },
      select: { id: true, projectId: true, authorUserId: true },
    });
    if (!existing) throw new NotFoundException('Actualité introuvable.');
    const project = await this.access.loadManageable(user, existing.projectId, { allowManager: true });
    // Le responsable (simple membre) ne supprime que ses propres actualités.
    if (!this.access.isAdmin(user) && existing.authorUserId !== user.id) {
      throw new ForbiddenException('Vous ne pouvez supprimer que vos propres actualités.');
    }
    this.access.assertWritable(project);
    const res = await this.prisma.projectUpdate.deleteMany({ where: { id: updateId } });
    if (res.count !== 1) throw new ConflictException('Cette actualité vient déjà d’être supprimée.');
    await this.logAudit(user, updateId, { action: 'JOURNAL_DELETE', projectId: existing.projectId });
    return { ok: true };
  }

  // ─── Notification ──────────────────────────────────────────────────────────

  private async notifyMembers(project: { id: string; associationId: string; antennaId: string | null; title: string }, headline: string) {
    if (!this.notifications) return;
    if (process.env.PROJECT_LIFE_NOTIFICATIONS_ENABLED === 'false') return;

    const members = await this.prisma.user.findMany({
      where: {
        associationId: project.associationId,
        role: UserRole.MEMBER,
        status: UserStatus.ACTIVE,
        deletedAt: null,
        ...(project.antennaId
          ? { memberships: { some: { antennaId: project.antennaId, status: { notIn: ['REJECTED', 'SUSPENDED'] }, leftAt: null } } }
          : {}),
      },
      select: { id: true },
      take: 5000,
    });

    for (let i = 0; i < members.length; i += NOTIFY_BATCH) {
      await Promise.allSettled(
        members.slice(i, i + NOTIFY_BATCH).map((m) =>
          this.notifications!.createForUserWithPush({
            associationId: project.associationId,
            userId: m.id,
            type: NotificationType.PROJECT_UPDATED,
            title: `📣 ${project.title}`,
            message: `Nouvelle actualité : ${headline}`,
            metadata: { url: '/member/projects', projectId: project.id },
            pushTitle: `📣 ${project.title}`,
            pushBody: headline,
          }),
        ),
      );
    }
  }
}
