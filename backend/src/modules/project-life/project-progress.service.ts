// backend/src/modules/project-life/project-progress.service.ts
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : AVANCEMENT du projet et indicateurs de COHÉRENCE
//   (avancement réel · calendrier · budget · financement), calculés par les règles pures de
//   `project-life-policy.ts`.
//   • `overview` : un projet (avancement, jalons, calendrier, budget, financeurs, alertes) ;
//   • `batch`    : plusieurs projets en 3 requêtes (cartes de liste : barre d'avancement, jalons en retard) ;
//   • seuils d'alerte configurables par association : `AssociationSetting` clé `projects.insights`
//     = {"budgetAheadPoints":20,"scheduleBehindPoints":20,"staleJournalDays":30}.
//   Lecture seule ; mêmes règles de visibilité que la liste des projets.
//
import { Injectable } from '@nestjs/common';
import { Prisma, ProjectStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { resolveAntennaScope } from '../../common/utils/antenna-scope.util';
import { ProjectFinanceService } from '../project-finance/project-finance.service';
import { ProjectAccessService } from './project-access.service';
import {
  computeFundingSummary,
  computeProjectProgress,
  resolveInsightThresholds,
  summarizeMilestones,
  type InsightThresholds,
} from './project-life-policy';

@Injectable()
export class ProjectProgressService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly finance: ProjectFinanceService,
  ) {}

  private async thresholds(associationId: string): Promise<InsightThresholds> {
    const row = await this.prisma.associationSetting.findUnique({
      where: { associationId_key: { associationId, key: 'projects.insights' } },
      select: { value: true },
    });
    return resolveInsightThresholds(row?.value);
  }

  async overview(user: AuthUser, projectId: string) {
    const project = await this.access.loadVisible(user, projectId);
    const [canWrite, canManageFunds, thresholds, journalRows, milestones, fundingRows, finances] = await Promise.all([
      this.access.can(user, project, { allowManager: true }),
      this.access.can(user, project),
      this.thresholds(user.associationId),
      this.prisma.projectUpdate.findMany({
        where: { projectId, published: true },
        orderBy: [{ createdAt: 'desc' }],
        take: 50,
        select: { progressPercent: true, createdAt: true, publishedAt: true },
      }),
      this.prisma.projectMilestone.findMany({
        where: { projectId },
        select: { id: true, title: true, dueDate: true, completedAt: true },
      }),
      this.prisma.projectFunding.findMany({
        where: { projectId },
        select: { status: true, currency: true, amount: true },
      }),
      this.finance.summaries(user, [projectId]),
    ]);

    const finance = finances[projectId] ?? null;
    const funding = computeFundingSummary({
      planned: project.budgetAmount !== null ? Number(project.budgetAmount) : null,
      currency: project.currency ?? 'EUR',
      rows: fundingRows.map((r) => ({ status: r.status, currency: r.currency, amount: Number(r.amount) })),
    });

    const lastWithProgress = journalRows.find((j) => j.progressPercent !== null);
    const progress = computeProjectProgress({
      status: project.status,
      startDate: project.startDate,
      endDate: project.endDate,
      journalPercent: lastWithProgress ? lastWithProgress.progressPercent : null,
      lastJournalAt: journalRows[0] ? journalRows[0].publishedAt ?? journalRows[0].createdAt : null,
      milestones,
      budgetPercent: finance && finance.executionRate !== null ? Math.round(finance.executionRate) : null,
      fundingCoveragePercent: funding.coveragePercent,
      now: new Date(),
      thresholds,
    });

    // Les membres ne voient pas les alertes de pilotage (réservées à l'équipe qui agit dessus).
    const sees = this.access.isAdmin(user) || project.managerUserId === user.id;
    return {
      projectId,
      ...progress,
      insights: sees ? progress.insights : [],
      funding: { ...funding },
      // Droits de l'appelant sur CE projet : le web n'affiche les boutons d'écriture que s'ils sont vrais.
      permissions: { canWrite, canManageFunds },
    };
  }

  /** Avancement de plusieurs projets (cartes de liste) : 3 requêtes quel que soit le nombre de projets. */
  async batch(user: AuthUser, idsRaw: string[]) {
    const ids = Array.from(new Set(idsRaw.filter((x) => typeof x === 'string' && x))).slice(0, 100);
    if (ids.length === 0) return {};

    const where: Prisma.ProjectWhereInput = { id: { in: ids }, associationId: user.associationId };
    if (user.role === UserRole.MEMBER) where.isPublicToMembers = true;
    const scope = resolveAntennaScope(user);
    if (scope) {
      where.AND = [{ OR: [{ antennaId: { in: scope } }, { status: { notIn: [ProjectStatus.PROPOSED, ProjectStatus.UNDER_REVIEW] } }] }];
    }
    const projects = await this.prisma.project.findMany({ where, select: { id: true, status: true } });
    const visible = projects.map((p) => p.id);
    if (visible.length === 0) return {};

    const [latest, milestones] = await Promise.all([
      this.prisma.projectUpdate.findMany({
        where: { projectId: { in: visible }, published: true, progressPercent: { not: null } },
        orderBy: [{ projectId: 'asc' }, { createdAt: 'desc' }],
        distinct: ['projectId'],
        select: { projectId: true, progressPercent: true },
      }),
      this.prisma.projectMilestone.findMany({
        where: { projectId: { in: visible } },
        select: { projectId: true, id: true, title: true, dueDate: true, completedAt: true },
      }),
    ]);

    const now = new Date();
    const out: Record<string, { progressPercent: number | null; source: 'JOURNAL' | 'MILESTONES' | 'NONE'; milestonesTotal: number; milestonesDone: number; milestonesLate: number }> = {};
    for (const p of projects) {
      const ms = milestones.filter((m) => m.projectId === p.id);
      const s = summarizeMilestones(ms, now);
      const j = latest.find((l) => l.projectId === p.id);
      let percent: number | null = null;
      let source: 'JOURNAL' | 'MILESTONES' | 'NONE' = 'NONE';
      if (j && j.progressPercent !== null) { percent = j.progressPercent; source = 'JOURNAL'; }
      else if (s.percent !== null) { percent = s.percent; source = 'MILESTONES'; }
      if (p.status === ProjectStatus.COMPLETED) percent = 100;
      out[p.id] = { progressPercent: percent, source, milestonesTotal: s.total, milestonesDone: s.done, milestonesLate: s.late };
    }
    return out;
  }
}
