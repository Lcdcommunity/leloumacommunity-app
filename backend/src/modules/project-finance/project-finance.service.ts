// backend/src/modules/project-finance/project-finance.service.ts
//
// v1.0 — 🆕 NOUVEAU (audit des projets) : budget RÉALISÉ à côté du budget PRÉVU, rattachement des dépenses
//   aux projets et changement de statut tracé. Module isolé : aucune route ni table existante n'est modifiée
//   (seule colonne ajoutée : `expenses.projectId`, nullable).
//   • `summaries`     : prévu / réalisé / engagé / reste / taux pour plusieurs projets (1 requête d'agrégation) ;
//   • `detail`        : idem pour un projet + liste des dépenses rattachées (admins uniquement) ;
//   • `linkable`      : dépenses non rattachées proposables ;
//   • `setExpenseProject` : (dé)rattache une dépense (transition conditionnée au statut, audit) ;
//   • `changeStatus`  : transition validée par `assertProjectTransition`, audit CHANGE_PROJECT_STATUS,
//     notification (in-app + push) au créateur / responsable du projet.
//   Cloisonnement : associationId du JWT ; ANTENNA_ADMIN limité à ses antennes ET au droit `canManageProjects`.
//
// 🔥 CORRIGÉ (votes) : quitter « À valider par les membres » annule le vote resté en cours ou en attente.
//
import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { AuditAction, ExpenseStatus, NotificationType, Prisma, ProjectStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { resolveAntennaScope } from '../../common/utils/antenna-scope.util';
import {
  assertProjectTransition,
  archivedAtFor,
  computeProjectFinance,
  normalizeProjectStatus,
  PROJECT_STATUS_LABELS,
  type ProjectFinance,
} from './projects-policy';
import { cancelOrphanProjectVotes } from '../project-votes/project-votes-sync';

const ADMIN_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.SYSTEM_ADMIN, UserRole.ANTENNA_ADMIN];
const LINKABLE_STATUSES: ExpenseStatus[] = [ExpenseStatus.PENDING_VALIDATION, ExpenseStatus.VALIDATED];

@Injectable()
export class ProjectFinanceService {
  private readonly logger = new Logger(ProjectFinanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  // ─── Utilitaires ───────────────────────────────────────────────────────────

  private isAdmin(user: AuthUser): boolean {
    return ADMIN_ROLES.includes(user.role);
  }

  /** Même règle de visibilité que la liste des projets : brouillons / à valider réservés à leur antenne. */
  private visibleWhere(user: AuthUser, ids?: string[]): Prisma.ProjectWhereInput {
    const where: Prisma.ProjectWhereInput = { associationId: user.associationId, ...(ids ? { id: { in: ids } } : {}) };
    const scope = resolveAntennaScope(user);
    if (scope) {
      where.AND = [
        {
          OR: [
            { antennaId: { in: scope } },
            { status: { notIn: [ProjectStatus.PROPOSED, ProjectStatus.UNDER_REVIEW] } },
          ],
        },
      ];
    }
    return where;
  }

  /** Antennes sur lesquelles l'admin peut agir (undefined = toutes) ; ANTENNA_ADMIN : droit canManageProjects. */
  private async manageScope(user: AuthUser): Promise<string[] | undefined> {
    if (!this.isAdmin(user)) throw new ForbiddenException('Accès réservé aux administrateurs.');
    if (user.role !== UserRole.ANTENNA_ADMIN) return undefined;
    const rows = await this.prisma.antennaAdminAssignment.findMany({
      where: { adminUserId: user.id, isActive: true, canManageProjects: true },
      select: { antennaId: true },
    });
    const ids = rows.map((r) => r.antennaId);
    if (ids.length === 0) throw new ForbiddenException("Vous n'avez pas le droit de gérer les projets.");
    return ids;
  }

  private async logAudit(
    action: AuditAction,
    user: AuthUser,
    entity: string,
    entityId: string,
    details: Record<string, string | number | boolean | null>,
  ) {
    if (!this.audit) return;
    try {
      await this.audit.log({ associationId: user.associationId, actorUserId: user.id, action, entity, entityId, details });
    } catch (err) {
      this.logger.warn(`Audit projet non enregistré : ${(err as Error)?.message ?? err}`);
    }
  }

  // ─── Lecture ───────────────────────────────────────────────────────────────

  async summaries(user: AuthUser, ids: string[]): Promise<Record<string, ProjectFinance>> {
    const unique = Array.from(new Set(ids.filter((x) => typeof x === 'string' && x))).slice(0, 100);
    if (unique.length === 0) return {};

    const projects = await this.prisma.project.findMany({
      where: this.visibleWhere(user, unique),
      select: { id: true, currency: true, budgetAmount: true, amountSpent: true, amountRaised: true },
    });
    if (projects.length === 0) return {};
    const visibleIds = projects.map((p) => p.id);

    const grouped = await this.prisma.expense.groupBy({
      by: ['projectId', 'status', 'currency'],
      where: { projectId: { in: visibleIds }, associationId: user.associationId, status: { in: LINKABLE_STATUSES } },
      _sum: { amount: true },
      _count: { _all: true },
    });

    const out: Record<string, ProjectFinance> = {};
    for (const p of projects) {
      out[p.id] = computeProjectFinance({
        projectId: p.id,
        currency: p.currency,
        planned: p.budgetAmount,
        manualSpent: p.amountSpent,
        raised: p.amountRaised,
        expenseRows: grouped
          .filter((g) => g.projectId === p.id)
          .map((g) => ({ status: g.status, currency: g.currency, total: g._sum.amount ?? 0, count: g._count._all })),
      });
    }
    return out;
  }

  async detail(user: AuthUser, projectId: string) {
    const summaries = await this.summaries(user, [projectId]);
    const finance = summaries[projectId];
    if (!finance) throw new NotFoundException('Projet introuvable.');

    let expenses: Array<Record<string, unknown>> = [];
    if (this.isAdmin(user)) {
      const scope = resolveAntennaScope(user);
      const rows = await this.prisma.expense.findMany({
        where: {
          projectId,
          associationId: user.associationId,
          ...(scope ? { antennaId: { in: scope } } : {}),
        },
        orderBy: { expenseDate: 'desc' },
        take: 100,
        select: {
          id: true, title: true, amount: true, currency: true, status: true, category: true,
          expenseDate: true, antenna: { select: { id: true, name: true } },
        },
      });
      expenses = rows.map((e) => ({ ...e, amount: Number(e.amount) }));
    }
    return { finance, expenses };
  }

  async linkable(user: AuthUser, projectId: string, q?: string) {
    const scope = await this.manageScope(user);
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, associationId: user.associationId },
      select: { id: true, antennaId: true },
    });
    if (!project) throw new NotFoundException('Projet introuvable.');
    if (scope && project.antennaId && !scope.includes(project.antennaId)) throw new NotFoundException('Projet introuvable.');

    const rows = await this.prisma.expense.findMany({
      where: {
        associationId: user.associationId,
        projectId: null,
        status: { in: LINKABLE_STATUSES },
        ...(scope ? { antennaId: { in: scope } } : {}),
        ...(q && q.trim() ? { title: { contains: q.trim(), mode: 'insensitive' as const } } : {}),
      },
      orderBy: { expenseDate: 'desc' },
      take: 50,
      select: {
        id: true, title: true, amount: true, currency: true, status: true, category: true,
        expenseDate: true, antenna: { select: { id: true, name: true } },
      },
    });
    return rows.map((e) => ({ ...e, amount: Number(e.amount) }));
  }

  // ─── Écriture ──────────────────────────────────────────────────────────────

  /** Rattache (projectId) ou détache (null) une dépense. */
  async setExpenseProject(user: AuthUser, expenseId: string, projectId: string | null) {
    const scope = await this.manageScope(user);

    const expense = await this.prisma.expense.findFirst({
      where: { id: expenseId, associationId: user.associationId, ...(scope ? { antennaId: { in: scope } } : {}) },
      select: { id: true, status: true, projectId: true, title: true },
    });
    if (!expense) throw new NotFoundException('Dépense introuvable.');

    if (projectId) {
      const project = await this.prisma.project.findFirst({
        where: { id: projectId, associationId: user.associationId },
        select: { id: true, status: true, antennaId: true, title: true },
      });
      if (!project || (scope && project.antennaId && !scope.includes(project.antennaId))) {
        throw new NotFoundException('Projet introuvable.');
      }
      if (project.status === ProjectStatus.ARCHIVED || project.status === ProjectStatus.CANCELLED) {
        throw new ConflictException('Ce projet est archivé ou annulé : on ne peut plus lui rattacher de dépense.');
      }
    }

    const res = await this.prisma.expense.updateMany({
      where: { id: expenseId, associationId: user.associationId, status: { in: LINKABLE_STATUSES } },
      data: { projectId },
    });
    if (res.count !== 1) throw new ConflictException('Cette dépense ne peut plus être rattachée (statut modifié).');

    await this.logAudit(AuditAction.UPDATE_PROJECT, user, 'Expense', expenseId, {
      action: projectId ? 'LINK_TO_PROJECT' : 'UNLINK_FROM_PROJECT',
      projectId: projectId ?? expense.projectId ?? null,
    });
    return { ok: true, expenseId, projectId };
  }

  /** Changement de statut décidé par un administrateur (validation, suspension, clôture, archivage…). */
  async changeStatus(user: AuthUser, projectId: string, rawStatus: unknown, comment?: string) {
    const scope = await this.manageScope(user);
    const to = normalizeProjectStatus(rawStatus);
    if (!to) throw new ConflictException('Le nouveau statut est obligatoire.');

    const project = await this.prisma.project.findFirst({
      where: { id: projectId, associationId: user.associationId },
      select: { id: true, title: true, status: true, antennaId: true, createdByUserId: true, managerUserId: true },
    });
    if (!project || (scope && (!project.antennaId || !scope.includes(project.antennaId)))) {
      throw new NotFoundException('Projet introuvable.');
    }

    // Valider un projet « à valider » est une décision du bureau : refusée à un admin d'antenne.
    if (user.role === UserRole.ANTENNA_ADMIN && project.status === ProjectStatus.UNDER_REVIEW) {
      throw new ForbiddenException('La validation de ce projet est réservée au bureau (Super Admin).');
    }

    const from = project.status;
    assertProjectTransition(from, to);
    if (to === from) return { ok: true, status: to, changed: false };

    // Réservation atomique de la transition (le statut lu ne doit pas avoir changé entre-temps).
    const res = await this.prisma.project.updateMany({
      where: { id: projectId, associationId: user.associationId, status: from },
      data: { status: to, archivedAt: archivedAtFor(to, from) },
    });
    if (res.count !== 1) throw new ConflictException('Le statut de ce projet vient de changer. Rechargez la page.');
    // Le projet quitte « À valider par les membres » : un vote resté ouvert ou en attente est annulé.
    await cancelOrphanProjectVotes(this.prisma, user.associationId, projectId);

    const note = typeof comment === 'string' && comment.trim() ? comment.trim().slice(0, 500) : null;
    await this.logAudit(AuditAction.CHANGE_PROJECT_STATUS, user, 'Project', projectId, {
      from,
      to,
      comment: note,
    });

    const recipients = Array.from(
      new Set([project.createdByUserId, project.managerUserId].filter((x): x is string => !!x && x !== user.id)),
    );
    for (const userId of recipients) {
      try {
        await this.notifications.createForUser({
          associationId: user.associationId,
          userId,
          type: NotificationType.PROJECT_STATUS_CHANGED,
          title: 'Statut du projet mis à jour',
          message: `Le projet « ${project.title} » est passé à « ${PROJECT_STATUS_LABELS[to]} ».${note ? ` Commentaire : ${note}` : ''}`,
          metadata: { projectId },
        });
      } catch (err) {
        this.logger.warn(`Notification statut projet non envoyée : ${(err as Error)?.message ?? err}`);
      }
    }
    return { ok: true, status: to, changed: true };
  }
}
