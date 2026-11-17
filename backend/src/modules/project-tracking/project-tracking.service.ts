// backend/src/modules/project-tracking/project-tracking.service.ts
//
// v1.2 — 🔥 CORRIGÉ : un membre actif recevait « Votre adhésion n'est rattachée à aucune antenne active ».
//   `resolveScope` exigeait `Membership.status = APPROVED`, mais la validation d'un compte ne met à jour que
//   `User.status` : la Membership d'un membre validé reste PENDING (défaut à l'inscription). On accepte
//   désormais APPROVED **ou** PENDING (non quittée) ; REJECTED / SUSPENDED restent exclues. Même règle que
//   JwtStrategy v1.3 ; le reste de l'application ne filtre pas sur ce statut.
//
// v1.1 — 🔥 CORRIGÉ : photos par relevé. `upsertEntry` accepte `photoIds` (absent = photos inchangées,
//   tableau = liste complète, dans l'ordre). Chaque photo doit être un fichier image NON supprimé de
//   l'association, envoyé par le membre lui-même ou déjà rattaché à un relevé de la MÊME fiche (un
//   collègue peut donc modifier un relevé sans perdre les photos des autres). Plafond = `maxPhotosPerEntry`
//   du modèle. `getRecord` renvoie les photos de chaque relevé + `maxPhotos`. Nouvelles méthodes pour les
//   exports (`recordForExport`, `projectForExport`) : même périmètre que la consultation.
//
// v1.0 — 🆕 NOUVEAU : suivi de projet par fiches (ex. « Programme de reboisement à Lélouma » :
//   un arbre = une fiche, relevés à 1/3/6/12 mois…). Module isolé, aucune table existante modifiée.
//
//   DROITS
//   • MEMBER        : tout membre ACTIF d'une antenne crée des fiches et saisit/modifie les relevés
//                     de SON antenne (seul le créateur d'une fiche vierge peut la supprimer).
//   • ANTENNA_ADMIN : consultation seule, limitée à ses antennes AFFECTÉES (jamais l'adhésion).
//   • SUPER_ADMIN   : consultation de toute l'association + configuration (modèles, activation du suivi
//                     sur un projet, désactivation). Aucun droit de saisie.
//   Le périmètre antenne d'un MEMBER vient de ses adhésions (Membership APPROVED ou PENDING, non quittée) :
//   `req.user` ne porte pas l'antenne.
//
//   INTÉGRITÉ
//   • Toute requête filtre par associationId (issu du JWT) et par antennes ; findFirst AVANT update/delete.
//   • Les relevés d'une fiche sont modifiés sous verrou de ligne (SELECT … FOR UPDATE) : les compteurs
//     dénormalisés (entriesCount, nextDueAt, lastState…) restent exacts si deux membres saisissent en même temps.
//   • À l'activation, la configuration du modèle est COPIÉE sur le projet : modifier un modèle plus tard
//     ne casse jamais les fiches existantes.
//
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AuditAction, FollowUpRecordStatus, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import {
  DEFAULT_REFORESTATION,
  FollowUpConfig,
  buildSearchText,
  checkpointDueDate,
  deriveRecord,
  getMaxPhotos,
  normalizeText,
  parseDay,
  readConfig,
  validateConfig,
  validateValues,
} from './follow-up.types';

interface Scope {
  associationId: string;
  role: UserRole;
  /** undefined = pas de filtre d'antenne (super admin). */
  antennaIds?: string[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const SOON_DAYS = 30;
/** Plafond d'une exportation (au-delà : filtrer par antenne). */
export const EXPORT_MAX_RECORDS = 20000;

@Injectable()
export class ProjectTrackingService {
  private readonly logger = new Logger(ProjectTrackingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ─── Périmètre ──────────────────────────────────────────────────────────────

  private async resolveScope(user: AuthUser): Promise<Scope> {
    if (!user.associationId) throw new ForbiddenException('Aucune association rattachée à ce compte.');
    const base = { associationId: user.associationId, role: user.role };

    if (user.role === UserRole.SUPER_ADMIN) return { ...base, antennaIds: undefined };

    if (user.role === UserRole.ANTENNA_ADMIN) {
      const rows = await this.prisma.antennaAdminAssignment.findMany({
        where: { adminUserId: user.id, isActive: true, antenna: { associationId: user.associationId } },
        select: { antennaId: true },
      });
      if (rows.length === 0) throw new ForbiddenException("Vous n'avez aucune antenne active assignée.");
      return { ...base, antennaIds: rows.map((r) => r.antennaId) };
    }

    if (user.role === UserRole.MEMBER) {
      const rows = await this.prisma.membership.findMany({
        where: {
          userId: user.id,
          associationId: user.associationId,
          status: { in: ['APPROVED', 'PENDING'] },
          leftAt: null,
        },
        orderBy: { isPrimary: 'desc' },
        select: { antennaId: true },
      });
      if (rows.length === 0) throw new ForbiddenException("Votre adhésion n'est rattachée à aucune antenne active.");
      return { ...base, antennaIds: rows.map((r) => r.antennaId) };
    }

    throw new ForbiddenException('Accès refusé.');
  }

  private projectVisibility(scope: Scope): Prisma.ProjectWhereInput {
    return {
      associationId: scope.associationId,
      ...(scope.antennaIds
        ? { OR: [{ antennaId: null }, { antennaId: { in: scope.antennaIds } }] }
        : {}),
      ...(scope.role === UserRole.MEMBER ? { isPublicToMembers: true } : {}),
    };
  }

  private recordWhere(scope: Scope, extra: Prisma.FollowUpRecordWhereInput = {}): Prisma.FollowUpRecordWhereInput {
    return {
      associationId: scope.associationId,
      ...(scope.antennaIds ? { antennaId: { in: scope.antennaIds } } : {}),
      ...extra,
    };
  }

  private assertMember(scope: Scope) {
    if (scope.role !== UserRole.MEMBER) {
      throw new ForbiddenException('Seuls les membres saisissent les fiches de suivi ; les administrateurs consultent.');
    }
  }

  private assertSuperAdmin(user: AuthUser) {
    if (user.role !== UserRole.SUPER_ADMIN) throw new ForbiddenException('Réservé au super administrateur.');
    if (!user.associationId) throw new ForbiddenException('Aucune association rattachée à ce compte.');
  }

  private async log(
    user: AuthUser,
    action: AuditAction,
    entity: string,
    entityId: string,
    details: Prisma.InputJsonValue,
    antennaId?: string,
  ) {
    try {
      await this.audit.log({
        associationId: user.associationId,
        antennaId,
        actorUserId: user.id,
        action,
        entity,
        entityId,
        details,
      });
    } catch {
      /* l'audit ne doit jamais faire échouer l'action métier */
    }
  }

  private async loadFollowUp(scope: Scope, projectId: string) {
    const fu = await this.prisma.projectFollowUp.findFirst({
      where: {
        projectId,
        associationId: scope.associationId,
        ...(scope.role === UserRole.SUPER_ADMIN ? {} : { isActive: true }),
        project: this.projectVisibility(scope),
      },
      include: {
        project: { select: { id: true, title: true, status: true, antennaId: true, locationText: true } },
      },
    });
    if (!fu) throw new NotFoundException('Suivi introuvable pour ce projet.');
    return fu;
  }

  // ─── Vue d'ensemble ────────────────────────────────────────────────────────

  async overview(user: AuthUser) {
    const scope = await this.resolveScope(user);
    const followUps = await this.prisma.projectFollowUp.findMany({
      where: {
        associationId: scope.associationId,
        ...(scope.role === UserRole.SUPER_ADMIN ? {} : { isActive: true }),
        project: this.projectVisibility(scope),
      },
      orderBy: { createdAt: 'desc' },
      include: { project: { select: { id: true, title: true, status: true, antennaId: true, locationText: true } } },
    });
    if (followUps.length === 0) return { items: [] };

    const ids = followUps.map((f) => f.id);
    const where = this.recordWhere(scope, { projectFollowUpId: { in: ids } });
    const now = new Date();
    const [totals, overdue, completed] = await Promise.all([
      this.prisma.followUpRecord.groupBy({ by: ['projectFollowUpId'], where, _count: { _all: true } }),
      this.prisma.followUpRecord.groupBy({
        by: ['projectFollowUpId'],
        where: { ...where, status: FollowUpRecordStatus.ACTIVE, nextDueAt: { lt: now } },
        _count: { _all: true },
      }),
      this.prisma.followUpRecord.groupBy({
        by: ['projectFollowUpId'],
        where: { ...where, status: FollowUpRecordStatus.COMPLETED },
        _count: { _all: true },
      }),
    ]);
    const pick = (rows: { projectFollowUpId: string; _count: { _all: number } }[], id: string) =>
      rows.find((r) => r.projectFollowUpId === id)?._count._all ?? 0;

    return {
      items: followUps.map((f) => ({
        id: f.id,
        projectId: f.projectId,
        name: f.name,
        subjectLabel: f.subjectLabel,
        isActive: f.isActive,
        project: f.project,
        stats: {
          total: pick(totals, f.id),
          overdue: pick(overdue, f.id),
          completed: pick(completed, f.id),
        },
      })),
    };
  }

  // ─── Détail d'un projet suivi ──────────────────────────────────────────────

  async projectDetail(user: AuthUser, projectId: string) {
    const scope = await this.resolveScope(user);
    const fu = await this.loadFollowUp(scope, projectId);
    const config = readConfig(fu.config);
    const where = this.recordWhere(scope, { projectFollowUpId: fu.id });
    const now = new Date();

    const [total, completed, overdue, byState, entriesAgg, byCheckpoint, byAntenna] = await Promise.all([
      this.prisma.followUpRecord.count({ where }),
      this.prisma.followUpRecord.count({ where: { ...where, status: FollowUpRecordStatus.COMPLETED } }),
      this.prisma.followUpRecord.count({ where: { ...where, status: FollowUpRecordStatus.ACTIVE, nextDueAt: { lt: now } } }),
      this.prisma.followUpRecord.groupBy({
        by: ['lastState', 'lastStateTone'],
        where: { ...where, lastState: { not: null } },
        _count: { _all: true },
      }),
      this.prisma.followUpRecord.aggregate({ where, _sum: { entriesCount: true } }),
      this.prisma.followUpEntry.groupBy({
        by: ['checkpointKey'],
        where: { record: where },
        _count: { _all: true },
      }),
      scope.role === UserRole.MEMBER
        ? Promise.resolve([] as { antennaId: string; _count: { _all: number } }[])
        : this.prisma.followUpRecord.groupBy({ by: ['antennaId'], where, _count: { _all: true } }),
    ]);

    let antennas: { antennaId: string; name: string; total: number }[] = [];
    if (byAntenna.length > 0) {
      const names = await this.prisma.antenna.findMany({
        where: { id: { in: byAntenna.map((a) => a.antennaId) }, associationId: scope.associationId },
        select: { id: true, name: true },
      });
      antennas = byAntenna
        .map((a) => ({
          antennaId: a.antennaId,
          name: names.find((n) => n.id === a.antennaId)?.name ?? '—',
          total: a._count._all,
        }))
        .sort((a, b) => b.total - a.total);
    }

    return {
      id: fu.id,
      name: fu.name,
      subjectLabel: fu.subjectLabel,
      isActive: fu.isActive,
      project: fu.project,
      config,
      canEdit: scope.role === UserRole.MEMBER,
      stats: {
        total,
        completed,
        overdue,
        entries: entriesAgg._sum.entriesCount ?? 0,
        expectedEntries: total * config.checkpoints.length,
        byState: byState.map((s) => ({ value: s.lastState, tone: s.lastStateTone, count: s._count._all })),
        byCheckpoint: byCheckpoint.map((c) => ({ key: c.checkpointKey, count: c._count._all })),
        byAntenna: antennas,
      },
    };
  }

  // ─── Fiches : liste ────────────────────────────────────────────────────────

  async listRecords(user: AuthUser, projectId: string, query: Record<string, unknown>) {
    const scope = await this.resolveScope(user);
    const fu = await this.loadFollowUp(scope, projectId);

    const page = Math.max(1, Math.min(Number.parseInt(String(query.page ?? '1'), 10) || 1, 1_000_000));
    const pageSize = Math.max(1, Math.min(Number.parseInt(String(query.pageSize ?? '20'), 10) || 20, 100));

    const extra: Prisma.FollowUpRecordWhereInput = { projectFollowUpId: fu.id };

    const status = String(query.status ?? '');
    if ((Object.values(FollowUpRecordStatus) as string[]).includes(status)) {
      extra.status = status as FollowUpRecordStatus;
    }
    const q = typeof query.q === 'string' ? normalizeText(query.q).slice(0, 80) : '';
    if (q) extra.searchText = { contains: q };

    const now = new Date();
    const due = String(query.due ?? '');
    if (due === 'overdue') {
      extra.status = FollowUpRecordStatus.ACTIVE;
      extra.nextDueAt = { lt: now };
    } else if (due === 'soon') {
      extra.status = FollowUpRecordStatus.ACTIVE;
      extra.nextDueAt = { gte: now, lte: new Date(now.getTime() + SOON_DAYS * DAY_MS) };
    }
    if (typeof query.state === 'string' && query.state) extra.lastState = query.state.slice(0, 60);

    const antennaId = typeof query.antennaId === 'string' ? query.antennaId : '';
    const where = this.recordWhere(scope, extra);
    if (antennaId) {
      // un filtre d'antenne ne peut que RESTREINDRE le périmètre autorisé
      if (scope.antennaIds && !scope.antennaIds.includes(antennaId)) {
        return { items: [], total: 0, page, pageSize };
      }
      where.antennaId = antennaId;
    }

    const [total, rows] = await Promise.all([
      this.prisma.followUpRecord.count({ where }),
      this.prisma.followUpRecord.findMany({
        where,
        orderBy: due ? [{ nextDueAt: 'asc' }, { id: 'asc' }] : [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          antenna: { select: { id: true, name: true } },
          createdByUser: { select: { id: true, firstName: true, lastName: true } },
        },
      }),
    ]);

    return { items: rows.map((r) => this.mapRecord(r, now)), total, page, pageSize };
  }

  private mapRecord(r: any, now: Date) {
    return {
      id: r.id,
      antenna: r.antenna ?? null,
      createdBy: r.createdByUser ?? null,
      referenceDate: r.referenceDate,
      info: r.info,
      status: r.status,
      entriesCount: r.entriesCount,
      totalCheckpoints: r.totalCheckpoints,
      lastState: r.lastState,
      lastStateTone: r.lastStateTone,
      lastEntryAt: r.lastEntryAt,
      nextDueAt: r.nextDueAt,
      isOverdue: r.status === FollowUpRecordStatus.ACTIVE && !!r.nextDueAt && r.nextDueAt < now,
      createdAt: r.createdAt,
    };
  }

  // ─── Fiches : détail ───────────────────────────────────────────────────────

  async getRecord(user: AuthUser, recordId: string) {
    const scope = await this.resolveScope(user);
    const record = await this.prisma.followUpRecord.findFirst({
      where: this.recordWhere(scope, { id: recordId }),
      include: {
        antenna: { select: { id: true, name: true } },
        createdByUser: { select: { id: true, firstName: true, lastName: true } },
        followUp: {
          select: {
            id: true, projectId: true, name: true, subjectLabel: true, config: true, isActive: true,
            project: { select: { id: true, title: true, antennaId: true, isPublicToMembers: true } },
          },
        },
        entries: {
          orderBy: { dueDate: 'asc' },
          include: {
            recordedByUser: { select: { id: true, firstName: true, lastName: true } },
            photos: {
              orderBy: { position: 'asc' },
              include: { fileAsset: { select: { id: true, url: true, deletedAt: true } } },
            },
          },
        },
      },
    });
    if (!record) throw new NotFoundException('Fiche introuvable.');
    if (scope.role !== UserRole.SUPER_ADMIN && !record.followUp.isActive) throw new NotFoundException('Fiche introuvable.');
    if (scope.role === UserRole.MEMBER && !record.followUp.project.isPublicToMembers) {
      throw new NotFoundException('Fiche introuvable.');
    }

    const config = readConfig(record.followUp.config);
    const now = new Date();
    const timeline = [...config.checkpoints]
      .sort((a, b) => a.offsetMonths - b.offsetMonths)
      .map((cp) => {
        const entry = record.entries.find((e) => e.checkpointKey === cp.key) ?? null;
        const dueDate = checkpointDueDate(record.referenceDate, cp);
        const state = entry
          ? 'done'
          : dueDate < now
            ? 'overdue'
            : dueDate.getTime() - now.getTime() <= SOON_DAYS * DAY_MS
              ? 'soon'
              : 'upcoming';
        return {
          key: cp.key,
          label: cp.label,
          offsetMonths: cp.offsetMonths,
          dueDate,
          state,
          entry: entry
            ? {
                observedAt: entry.observedAt,
                data: entry.data,
                recordedBy: entry.recordedByUser ?? null,
                updatedAt: entry.updatedAt,
                photos: entry.photos
                  .filter((p) => !p.fileAsset.deletedAt && !!p.fileAsset.url)
                  .map((p) => ({ id: p.fileAsset.id, url: p.fileAsset.url as string })),
              }
            : null,
        };
      });

    return {
      ...this.mapRecord(record, now),
      followUp: {
        id: record.followUp.id,
        projectId: record.followUp.projectId,
        name: record.followUp.name,
        subjectLabel: record.followUp.subjectLabel,
        projectTitle: record.followUp.project.title,
        config,
        maxPhotos: getMaxPhotos(config),
      },
      canEdit: scope.role === UserRole.MEMBER && record.followUp.isActive,
      canDelete: scope.role === UserRole.MEMBER && record.createdByUserId === user.id && record.entriesCount === 0,
      timeline,
    };
  }

  // ─── Fiches : création / modification / suppression (MEMBER) ───────────────

  async createRecord(user: AuthUser, projectId: string, body: any) {
    const scope = await this.resolveScope(user);
    this.assertMember(scope);
    const fu = await this.loadFollowUp(scope, projectId);
    const config = readConfig(fu.config);

    const info = validateValues(config.infoFields, body?.info, 'Fiche');
    const referenceDate = parseDay(body?.referenceDate, config.referenceDateLabel);

    // Antenne de la fiche : celle du projet si elle est fixée, sinon une antenne du membre.
    let antennaId: string;
    if (fu.project.antennaId) {
      antennaId = fu.project.antennaId;
    } else if (typeof body?.antennaId === 'string' && scope.antennaIds!.includes(body.antennaId)) {
      antennaId = body.antennaId;
    } else {
      antennaId = scope.antennaIds![0];
    }

    const derived = deriveRecord(config, referenceDate, []);
    const created = await this.prisma.followUpRecord.create({
      data: {
        associationId: scope.associationId,
        antennaId,
        projectFollowUpId: fu.id,
        createdByUserId: user.id,
        referenceDate,
        info: info as Prisma.InputJsonValue,
        searchText: buildSearchText(config, info),
        status: derived.status,
        totalCheckpoints: derived.totalCheckpoints,
        entriesCount: 0,
        nextDueAt: derived.nextDueAt,
      },
      select: { id: true },
    });

    await this.log(user, AuditAction.CREATE, 'FollowUpRecord', created.id, { projectId, info }, antennaId);
    return this.getRecord(user, created.id);
  }

  async updateRecord(user: AuthUser, recordId: string, body: any) {
    const scope = await this.resolveScope(user);
    this.assertMember(scope);

    const record = await this.prisma.followUpRecord.findFirst({
      where: this.recordWhere(scope, { id: recordId }),
      include: { followUp: { select: { config: true, isActive: true } } },
    });
    if (!record || !record.followUp.isActive) throw new NotFoundException('Fiche introuvable.');
    const config = readConfig(record.followUp.config);

    const data: Prisma.FollowUpRecordUncheckedUpdateManyInput = {};

    if (body?.info !== undefined) {
      const info = validateValues(config.infoFields, body.info, 'Fiche');
      data.info = info as Prisma.InputJsonValue;
      data.searchText = buildSearchText(config, info);
    }

    if (body?.referenceDate !== undefined) {
      const ref = parseDay(body.referenceDate, config.referenceDateLabel);
      if (ref.getTime() !== record.referenceDate.getTime()) {
        if (record.entriesCount > 0) {
          throw new ConflictException(`« ${config.referenceDateLabel} » ne peut plus changer : des relevés sont déjà saisis.`);
        }
        const derived = deriveRecord(config, ref, []);
        data.referenceDate = ref;
        data.nextDueAt = derived.nextDueAt;
      }
    }

    if (typeof body?.closed === 'boolean') {
      if (body.closed) {
        data.status = FollowUpRecordStatus.CLOSED;
      } else if (record.status === FollowUpRecordStatus.CLOSED) {
        const entries = await this.prisma.followUpEntry.findMany({
          where: { recordId },
          select: { checkpointKey: true, observedAt: true, data: true },
        });
        data.status = deriveRecord(config, record.referenceDate, entries).status;
      }
    }

    if (Object.keys(data).length === 0) return this.getRecord(user, recordId);

    // Mise à jour conditionnée au périmètre (pas d'update par id seul)
    const res = await this.prisma.followUpRecord.updateMany({
      where: this.recordWhere(scope, { id: recordId }),
      data,
    });
    if (res.count !== 1) throw new NotFoundException('Fiche introuvable.');

    await this.log(user, AuditAction.UPDATE, 'FollowUpRecord', recordId, { fields: Object.keys(data) }, record.antennaId);
    return this.getRecord(user, recordId);
  }

  async deleteRecord(user: AuthUser, recordId: string) {
    const scope = await this.resolveScope(user);
    this.assertMember(scope);

    const record = await this.prisma.followUpRecord.findFirst({
      where: this.recordWhere(scope, { id: recordId }),
      select: { id: true, antennaId: true, createdByUserId: true, entriesCount: true },
    });
    if (!record) throw new NotFoundException('Fiche introuvable.');
    if (record.createdByUserId !== user.id) throw new ForbiddenException('Seul le créateur de la fiche peut la supprimer.');

    const res = await this.prisma.followUpRecord.deleteMany({
      where: this.recordWhere(scope, { id: recordId, createdByUserId: user.id, entries: { none: {} } }),
    });
    if (res.count !== 1) throw new ConflictException('Cette fiche contient déjà des relevés : clôture-la plutôt que de la supprimer.');

    await this.log(user, AuditAction.DELETE, 'FollowUpRecord', recordId, {}, record.antennaId);
    return { ok: true };
  }

  // ─── Relevés (MEMBER) ──────────────────────────────────────────────────────

  async upsertEntry(user: AuthUser, recordId: string, checkpointKey: string, body: any) {
    const scope = await this.resolveScope(user);
    this.assertMember(scope);

    const record = await this.prisma.followUpRecord.findFirst({
      where: this.recordWhere(scope, { id: recordId }),
      include: { followUp: { select: { config: true, isActive: true } } },
    });
    if (!record || !record.followUp.isActive) throw new NotFoundException('Fiche introuvable.');
    if (record.status === FollowUpRecordStatus.CLOSED) throw new ConflictException('Cette fiche est clôturée.');

    const config: FollowUpConfig = readConfig(record.followUp.config);
    const cp = config.checkpoints.find((c) => c.key === checkpointKey);
    if (!cp) throw new NotFoundException('Relevé inconnu pour ce modèle.');

    const data = validateValues(config.entryFields, body?.data, 'Relevé');
    const observedAt = body?.observedAt ? parseDay(body.observedAt, "Date d'observation") : parseDay(new Date());
    if (observedAt.getTime() > Date.now() + DAY_MS) throw new BadRequestException("La date d'observation ne peut pas être dans le futur.");
    if (observedAt < record.referenceDate) {
      throw new BadRequestException(`La date d'observation ne peut pas précéder « ${config.referenceDateLabel} ».`);
    }
    const dueDate = checkpointDueDate(record.referenceDate, cp);
    const photoIds = await this.resolvePhotoIds(scope, user, recordId, body?.photoIds, getMaxPhotos(config));

    await this.prisma.$transaction(async (tx) => {
      // verrou de ligne : sérialise les saisies concurrentes sur la même fiche
      await tx.$queryRaw`SELECT "id" FROM "follow_up_records" WHERE "id" = ${recordId} FOR UPDATE`;

      const fresh = await tx.followUpRecord.findUnique({
        where: { id: recordId },
        select: { status: true, referenceDate: true },
      });
      if (!fresh) throw new NotFoundException('Fiche introuvable.');
      if (fresh.status === FollowUpRecordStatus.CLOSED) throw new ConflictException('Cette fiche est clôturée.');

      const entry = await tx.followUpEntry.upsert({
        where: { recordId_checkpointKey: { recordId, checkpointKey } },
        create: {
          recordId,
          checkpointKey,
          dueDate: checkpointDueDate(fresh.referenceDate, cp),
          observedAt,
          data: data as Prisma.InputJsonValue,
          recordedByUserId: user.id,
        },
        update: { observedAt, data: data as Prisma.InputJsonValue, recordedByUserId: user.id },
        select: { id: true },
      });

      if (photoIds !== undefined) {
        // liste complète remplacée sous le verrou de la fiche : aucune course possible
        await tx.followUpEntryPhoto.deleteMany({ where: { entryId: entry.id } });
        if (photoIds.length > 0) {
          await tx.followUpEntryPhoto.createMany({
            data: photoIds.map((fileAssetId, position) => ({ entryId: entry.id, fileAssetId, position })),
          });
        }
      }

      const entries = await tx.followUpEntry.findMany({
        where: { recordId },
        select: { checkpointKey: true, observedAt: true, data: true },
      });
      const d = deriveRecord(config, fresh.referenceDate, entries);
      await tx.followUpRecord.update({
        where: { id: recordId },
        data: {
          entriesCount: d.entriesCount,
          totalCheckpoints: d.totalCheckpoints,
          nextDueAt: d.nextDueAt,
          status: d.status,
          lastState: d.lastState,
          lastStateTone: d.lastStateTone,
          lastEntryAt: d.lastEntryAt,
        },
      });
    });

    await this.log(
      user,
      AuditAction.UPDATE,
      'FollowUpEntry',
      recordId,
      { checkpointKey, dueDate: dueDate.toISOString(), data, ...(photoIds ? { photos: photoIds.length } : {}) },
      record.antennaId,
    );
    return this.getRecord(user, recordId);
  }

  /**
   * Valide la liste de photos d'un relevé. `undefined` = ne pas toucher aux photos existantes.
   * Une photo doit être une image non supprimée de l'association, envoyée par le membre lui-même
   * ou déjà rattachée à un relevé de la même fiche.
   */
  private async resolvePhotoIds(
    scope: Scope,
    user: AuthUser,
    recordId: string,
    raw: unknown,
    max: number,
  ): Promise<string[] | undefined> {
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw) || raw.some((x) => typeof x !== 'string' || !x || x.length > 64)) {
      throw new BadRequestException('Liste de photos invalide.');
    }
    const ids = [...new Set(raw as string[])];
    if (ids.length === 0) return [];
    if (max === 0) throw new BadRequestException('Les photos ne sont pas activées pour ce suivi.');
    if (ids.length > max) throw new BadRequestException(`${max} photo${max > 1 ? 's' : ''} maximum par relevé.`);

    const [assets, attached] = await Promise.all([
      this.prisma.fileAsset.findMany({
        where: { id: { in: ids }, associationId: scope.associationId, deletedAt: null, mimeType: { startsWith: 'image/' } },
        select: { id: true, uploadedByUserId: true },
      }),
      this.prisma.followUpEntryPhoto.findMany({
        where: { fileAssetId: { in: ids }, entry: { recordId } },
        select: { fileAssetId: true },
      }),
    ]);
    const attachedIds = new Set(attached.map((a) => a.fileAssetId));
    const allowed = new Set(
      assets.filter((a) => a.uploadedByUserId === user.id || attachedIds.has(a.id)).map((a) => a.id),
    );
    if (ids.some((id) => !allowed.has(id))) {
      throw new BadRequestException('Une des photos est introuvable ou ne t’appartient pas : renvoie-la.');
    }
    return ids;
  }

  // ─── Données pour les exports (PDF / Excel) ────────────────────────────────

  /** Fiche complète (même périmètre que la consultation) + identité de l'association pour l'en-tête. */
  async recordForExport(user: AuthUser, recordId: string) {
    const record = await this.getRecord(user, recordId); // applique périmètre + droits de lecture
    const assoc = await this.prisma.association.findUnique({
      where: { id: user.associationId },
      select: { name: true },
    });
    return { record, associationName: assoc?.name ?? '' };
  }

  /** Fiche vierge imprimable (à remplir à la main) : modèle du projet, sans aucune donnée de fiche. */
  async blankSheetForExport(user: AuthUser, projectId: string) {
    const scope = await this.resolveScope(user);
    const fu = await this.loadFollowUp(scope, projectId);
    const assoc = await this.prisma.association.findUnique({
      where: { id: scope.associationId },
      select: { name: true },
    });
    return {
      associationName: assoc?.name ?? '',
      projectTitle: fu.project.title,
      subjectLabel: fu.subjectLabel,
      followUpName: fu.name,
      config: readConfig(fu.config),
    };
  }

  /**
   * Toutes les fiches (et leurs relevés) d'un projet pour l'export Excel, par lots (pas de chargement
   * monolithique). Périmètre identique à la consultation ; `antennaId` ne peut que restreindre.
   */
  async projectForExport(user: AuthUser, projectId: string, antennaId?: string) {
    const scope = await this.resolveScope(user);
    const fu = await this.loadFollowUp(scope, projectId);
    const config = readConfig(fu.config);

    if (antennaId && scope.antennaIds && !scope.antennaIds.includes(antennaId)) {
      return { fu, config, associationName: '', records: [] as any[] };
    }
    const where = this.recordWhere(scope, { projectFollowUpId: fu.id, ...(antennaId ? { antennaId } : {}) });
    const total = await this.prisma.followUpRecord.count({ where });
    if (total > EXPORT_MAX_RECORDS) {
      throw new BadRequestException(
        `Trop de fiches pour un seul export (${total}, maximum ${EXPORT_MAX_RECORDS}) : filtre par antenne.`,
      );
    }

    const records: any[] = [];
    let cursor: string | undefined;
    for (;;) {
      const batch = await this.prisma.followUpRecord.findMany({
        where,
        orderBy: { id: 'asc' },
        take: 500,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        include: {
          antenna: { select: { name: true } },
          entries: { include: { _count: { select: { photos: true } } } },
        },
      });
      if (batch.length === 0) break;
      records.push(...batch);
      cursor = batch[batch.length - 1].id;
      if (batch.length < 500) break;
    }

    const assoc = await this.prisma.association.findUnique({
      where: { id: scope.associationId },
      select: { name: true },
    });
    return { fu, config, associationName: assoc?.name ?? '', records };
  }

  /**
   * Trace d'un export dans les journaux applicatifs (l'enum AuditAction n'a pas de valeur « export » :
   * on évite d'en ajouter une, ce qui exigerait une migration d'enum sur la prod).
   */
  logExport(user: AuthUser, kind: string, target: string, count?: number) {
    this.logger.log(`Export ${kind} · cible=${target} · user=${user.id} · assoc=${user.associationId}${count !== undefined ? ` · lignes=${count}` : ''}`);
  }

  // ─── Configuration (SUPER_ADMIN) ───────────────────────────────────────────

  /** Crée le modèle « Reboisement » de l'association s'il n'existe pas encore (idempotent). */
  private async ensureDefaultTemplates(associationId: string) {
    await this.prisma.followUpTemplate.upsert({
      where: { associationId_code: { associationId, code: DEFAULT_REFORESTATION.code } },
      create: {
        associationId,
        code: DEFAULT_REFORESTATION.code,
        name: DEFAULT_REFORESTATION.name,
        description: DEFAULT_REFORESTATION.description,
        subjectLabel: DEFAULT_REFORESTATION.subjectLabel,
        config: DEFAULT_REFORESTATION.config as unknown as Prisma.InputJsonValue,
      },
      update: {},
    });
  }

  async listTemplates(user: AuthUser) {
    this.assertSuperAdmin(user);
    await this.ensureDefaultTemplates(user.associationId);
    const items = await this.prisma.followUpTemplate.findMany({
      where: { associationId: user.associationId },
      orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
      include: { _count: { select: { projectFollowUps: true } } },
    });
    return {
      items: items.map((t) => ({
        id: t.id,
        code: t.code,
        name: t.name,
        description: t.description,
        subjectLabel: t.subjectLabel,
        isActive: t.isActive,
        config: t.config,
        usedByProjects: t._count.projectFollowUps,
      })),
    };
  }

  private slugify(name: string): string {
    const s = normalizeText(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return s || 'modele';
  }

  async createTemplate(user: AuthUser, body: any) {
    this.assertSuperAdmin(user);
    const name = this.str(body?.name, 'Nom du modèle', 80);
    const config = validateConfig(body?.config);
    const subjectLabel = body?.subjectLabel ? this.str(body.subjectLabel, 'Libellé d’une fiche', 40) : 'Fiche';
    const description = typeof body?.description === 'string' && body.description.trim() ? body.description.trim().slice(0, 500) : null;

    const base = this.slugify(typeof body?.code === 'string' && body.code.trim() ? body.code : name);
    let code = base;
    for (let i = 2; i < 50; i++) {
      const exists = await this.prisma.followUpTemplate.findUnique({
        where: { associationId_code: { associationId: user.associationId, code } },
        select: { id: true },
      });
      if (!exists) break;
      code = `${base}-${i}`;
    }

    try {
      const t = await this.prisma.followUpTemplate.create({
        data: {
          associationId: user.associationId,
          code,
          name,
          description,
          subjectLabel,
          config: config as unknown as Prisma.InputJsonValue,
          createdByUserId: user.id,
        },
      });
      await this.log(user, AuditAction.CREATE, 'FollowUpTemplate', t.id, { name, code });
      return t;
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('Un modèle avec ce code existe déjà.');
      throw e;
    }
  }

  async updateTemplate(user: AuthUser, id: string, body: any) {
    this.assertSuperAdmin(user);
    const existing = await this.prisma.followUpTemplate.findFirst({
      where: { id, associationId: user.associationId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Modèle introuvable.');

    const data: Prisma.FollowUpTemplateUncheckedUpdateManyInput = {};
    if (body?.name !== undefined) data.name = this.str(body.name, 'Nom du modèle', 80);
    if (body?.subjectLabel !== undefined) data.subjectLabel = this.str(body.subjectLabel, 'Libellé d’une fiche', 40);
    if (body?.description !== undefined) {
      data.description = typeof body.description === 'string' && body.description.trim() ? body.description.trim().slice(0, 500) : null;
    }
    if (typeof body?.isActive === 'boolean') data.isActive = body.isActive;
    if (body?.config !== undefined) data.config = validateConfig(body.config) as unknown as Prisma.InputJsonValue;
    if (Object.keys(data).length === 0) throw new BadRequestException('Aucune modification fournie.');

    const res = await this.prisma.followUpTemplate.updateMany({
      where: { id, associationId: user.associationId },
      data,
    });
    if (res.count !== 1) throw new NotFoundException('Modèle introuvable.');
    await this.log(user, AuditAction.UPDATE, 'FollowUpTemplate', id, { fields: Object.keys(data) });
    return { ok: true };
  }

  async availableProjects(user: AuthUser) {
    this.assertSuperAdmin(user);
    const items = await this.prisma.project.findMany({
      where: {
        associationId: user.associationId,
        followUp: { is: null },
        status: { notIn: ['CANCELLED', 'ARCHIVED'] },
      },
      orderBy: { createdAt: 'desc' },
      take: 300,
      select: { id: true, title: true, status: true, antennaId: true },
    });
    return { items };
  }

  async activate(user: AuthUser, projectId: string, body: any) {
    this.assertSuperAdmin(user);
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, associationId: user.associationId },
      select: { id: true, title: true },
    });
    if (!project) throw new NotFoundException('Projet introuvable.');

    const template = await this.prisma.followUpTemplate.findFirst({
      where: { id: String(body?.templateId ?? ''), associationId: user.associationId, isActive: true },
    });
    if (!template) throw new NotFoundException('Modèle introuvable ou désactivé.');

    try {
      const fu = await this.prisma.projectFollowUp.create({
        data: {
          associationId: user.associationId,
          projectId,
          templateId: template.id,
          name: body?.name ? this.str(body.name, 'Nom du suivi', 80) : template.name,
          subjectLabel: template.subjectLabel,
          config: template.config as Prisma.InputJsonValue, // copie figée
          createdByUserId: user.id,
        },
        select: { id: true },
      });
      await this.log(user, AuditAction.CREATE, 'ProjectFollowUp', fu.id, { projectId, templateId: template.id });
      return { id: fu.id };
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('Un suivi est déjà activé sur ce projet.');
      throw e;
    }
  }

  async setFollowUpActive(user: AuthUser, projectId: string, isActive: unknown) {
    this.assertSuperAdmin(user);
    if (typeof isActive !== 'boolean') throw new BadRequestException('isActive (booléen) obligatoire.');
    const res = await this.prisma.projectFollowUp.updateMany({
      where: { projectId, associationId: user.associationId },
      data: { isActive },
    });
    if (res.count !== 1) throw new NotFoundException('Suivi introuvable pour ce projet.');
    await this.log(user, AuditAction.UPDATE, 'ProjectFollowUp', projectId, { isActive });
    return { ok: true };
  }

  /** Retire un suivi qui ne contient encore aucune fiche (erreur de configuration). */
  async removeFollowUp(user: AuthUser, projectId: string) {
    this.assertSuperAdmin(user);
    const res = await this.prisma.projectFollowUp.deleteMany({
      where: { projectId, associationId: user.associationId, records: { none: {} } },
    });
    if (res.count !== 1) {
      throw new ConflictException('Suivi introuvable, ou déjà utilisé par des fiches : désactive-le plutôt que de le supprimer.');
    }
    await this.log(user, AuditAction.DELETE, 'ProjectFollowUp', projectId, {});
    return { ok: true };
  }

  private str(v: unknown, label: string, max: number): string {
    if (typeof v !== 'string' || !v.trim()) throw new BadRequestException(`${label} obligatoire.`);
    const t = v.trim();
    if (t.length > max) throw new BadRequestException(`${label} trop long (${max} caractères max).`);
    return t;
  }
}