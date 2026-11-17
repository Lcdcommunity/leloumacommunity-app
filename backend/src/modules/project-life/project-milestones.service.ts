// backend/src/modules/project-life/project-milestones.service.ts
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : JALONS d'un projet (étapes datées, atteintes / en retard).
//   Table nouvelle `project_milestones`. Lecture : tout utilisateur voyant le projet ; écriture : administrateurs
//   (droit `canManageProjects`) et responsable du projet. « Atteint » / « rouvert » = transition conditionnée
//   (`updateMany`, 409 si déjà fait) pour éviter les doubles clics et les écritures concurrentes.
//   Plafond MAX_MILESTONES par projet.
//
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { AuditAction, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { ProjectAccessService } from './project-access.service';
import { cleanText, milestoneState, optionalDate } from './project-life-policy';

const MAX_MILESTONES = 50;

@Injectable()
export class ProjectMilestonesService {
  private readonly logger = new Logger(ProjectMilestonesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  private async logAudit(user: AuthUser, entityId: string, details: Record<string, string | number | boolean | null>) {
    if (!this.audit) return;
    try {
      await this.audit.log({
        associationId: user.associationId,
        actorUserId: user.id,
        action: AuditAction.UPDATE_PROJECT,
        entity: 'ProjectMilestone',
        entityId,
        details,
      });
    } catch (err) {
      this.logger.warn(`Audit jalon non enregistré : ${(err as Error)?.message ?? err}`);
    }
  }

  private shape(m: {
    id: string;
    projectId: string;
    title: string;
    description: string | null;
    dueDate: Date | null;
    completedAt: Date | null;
    sortOrder: number;
  }) {
    return {
      id: m.id,
      projectId: m.projectId,
      title: m.title,
      description: m.description,
      dueDate: m.dueDate ? m.dueDate.toISOString() : null,
      completedAt: m.completedAt ? m.completedAt.toISOString() : null,
      sortOrder: m.sortOrder,
      state: milestoneState(m, new Date()),
    };
  }

  async list(user: AuthUser, projectId: string) {
    await this.access.loadVisible(user, projectId);
    const rows = await this.prisma.projectMilestone.findMany({
      where: { projectId, associationId: user.associationId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((r) => this.shape(r));
  }

  async create(user: AuthUser, projectId: string, body: Record<string, unknown>) {
    const project = await this.access.loadManageable(user, projectId, { allowManager: true });
    this.access.assertWritable(project);

    const title = cleanText(body.title, 'Le titre du jalon', { required: true, max: 160 }) as string;
    const description = cleanText(body.description, 'La description', { max: 1000 }) ?? null;
    const dueDate = optionalDate(body.dueDate, "L'échéance") ?? null;

    const count = await this.prisma.projectMilestone.count({ where: { projectId } });
    if (count >= MAX_MILESTONES) throw new BadRequestException(`${MAX_MILESTONES} jalons maximum par projet.`);
    const last = await this.prisma.projectMilestone.aggregate({ where: { projectId }, _max: { sortOrder: true } });

    const created = await this.prisma.projectMilestone.create({
      data: {
        projectId,
        associationId: user.associationId,
        title,
        description,
        dueDate,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
        createdByUserId: user.id,
      },
    });
    await this.logAudit(user, created.id, { action: 'MILESTONE_CREATE', projectId });
    return this.shape(created);
  }

  private async loadForWrite(user: AuthUser, milestoneId: string) {
    const m = await this.prisma.projectMilestone.findFirst({
      where: { id: milestoneId, associationId: user.associationId },
    });
    if (!m) throw new NotFoundException('Jalon introuvable.');
    const project = await this.access.loadManageable(user, m.projectId, { allowManager: true });
    this.access.assertWritable(project);
    return m;
  }

  async update(user: AuthUser, milestoneId: string, body: Record<string, unknown>) {
    const m = await this.loadForWrite(user, milestoneId);
    const data: Prisma.ProjectMilestoneUpdateInput = {};
    if (body.title !== undefined) data.title = cleanText(body.title, 'Le titre du jalon', { required: true, max: 160 }) as string;
    const description = cleanText(body.description, 'La description', { max: 1000 });
    if (description !== undefined) data.description = description;
    const dueDate = optionalDate(body.dueDate, "L'échéance");
    if (dueDate !== undefined) data.dueDate = dueDate;
    if (body.sortOrder !== undefined) {
      const n = Number(body.sortOrder);
      if (!Number.isInteger(n) || n < 0 || n > 10_000) throw new BadRequestException("L'ordre est invalide.");
      data.sortOrder = n;
    }
    const updated = await this.prisma.projectMilestone.update({ where: { id: m.id }, data });
    await this.logAudit(user, m.id, { action: 'MILESTONE_UPDATE', projectId: m.projectId });
    return this.shape(updated);
  }

  async complete(user: AuthUser, milestoneId: string) {
    const m = await this.loadForWrite(user, milestoneId);
    const res = await this.prisma.projectMilestone.updateMany({
      where: { id: m.id, associationId: user.associationId, completedAt: null },
      data: { completedAt: new Date(), completedByUserId: user.id },
    });
    if (res.count !== 1) throw new ConflictException('Ce jalon est déjà marqué comme atteint.');
    await this.logAudit(user, m.id, { action: 'MILESTONE_COMPLETE', projectId: m.projectId });
    return this.shape(await this.prisma.projectMilestone.findUniqueOrThrow({ where: { id: m.id } }));
  }

  async reopen(user: AuthUser, milestoneId: string) {
    const m = await this.loadForWrite(user, milestoneId);
    const res = await this.prisma.projectMilestone.updateMany({
      where: { id: m.id, associationId: user.associationId, completedAt: { not: null } },
      data: { completedAt: null, completedByUserId: null },
    });
    if (res.count !== 1) throw new ConflictException("Ce jalon n'est pas marqué comme atteint.");
    await this.logAudit(user, m.id, { action: 'MILESTONE_REOPEN', projectId: m.projectId });
    return this.shape(await this.prisma.projectMilestone.findUniqueOrThrow({ where: { id: m.id } }));
  }

  async remove(user: AuthUser, milestoneId: string) {
    const m = await this.loadForWrite(user, milestoneId);
    const res = await this.prisma.projectMilestone.deleteMany({ where: { id: m.id, associationId: user.associationId } });
    if (res.count !== 1) throw new ConflictException('Ce jalon vient déjà d’être supprimé.');
    await this.logAudit(user, m.id, { action: 'MILESTONE_DELETE', projectId: m.projectId });
    return { ok: true };
  }
}
