// backend/src/modules/project-votes/project-votes.service.ts
//
// v1.1 — 🆕 AJOUT : condition « à jour de cotisation » (`VoteSession.maxLateMonths`, réglage `projects.memberVote` surchargeable
//   à l'ouverture) : taille de l'électorat, refus explicite (403) d'un membre en retard, motif renvoyé AVANT le clic
//   (`myEligibility`), notification d'ouverture limitée aux électeurs éligibles. Null = comportement historique.
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : PARCOURS DE VOTE DES MEMBRES pour un projet en statut
//   MEMBER_APPROVAL_PENDING (jusqu'ici sans aucun parcours).
//   Cycle : le bureau OUVRE un vote (VoteSession OPEN) → les membres de l'antenne du projet (toute l'association
//   si le projet n'a pas d'antenne) VOTENT pour / contre / abstention → le vote est CLOS (manuellement ou
//   automatiquement à l'échéance, de façon idempotente, sans cron) → le bureau APPLIQUE la décision (statut du
//   projet) et le vote passe PUBLISHED, les membres sont informés du résultat.
//   • ANONYME en base (comme les scrutins) : `ProjectVoteParticipation` (émargement : unique(session, votant),
//     anti double vote, aucun choix) et `ProjectVoteBallot` (le choix, uuid, ni votant ni date) ne sont reliés
//     par aucune clé ; aucune route n'expose jamais un votant. L'ancienne table nominative `project_votes`
//     n'est plus alimentée ;
//   • réglages par association (`projects.memberVote`) surchargeables à l'ouverture (durée, quorum, seuil
//     d'approbation, abstention, visibilité des résultats LIVE / AFTER_CLOSE) ;
//   • toutes les transitions sont réservées par `updateMany` conditionné au statut (409 sinon) ;
//   • le statut du projet est changé par `ProjectFinanceService.changeStatus` (transition validée, audit,
//     notification au créateur) — jamais en direct ;
//   • notifications (in-app + push) aux électeurs à l'ouverture et au résultat, par lots, hors chemin de
//     réponse ; coupe-circuit PROJECT_VOTES_NOTIFICATIONS_ENABLED=false.
//
// v1.2 — 🔥 CORRIGÉ : (1) résultat d'un vote clos figé (électorat à la clôture) ; (2) vote annulé si le projet
//   n'est plus « À valider par les membres » (avant : vote coincé).
//
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { AuditAction, NotificationType, Prisma, ProjectStatus, UserRole, UserStatus, VoteChoice, VoteSessionStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import { ProjectFinanceService } from '../project-finance/project-finance.service';
import { lateReason, ProjectVoteEligibilityService } from './project-vote-eligibility.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { resolveAntennaScope } from '../../common/utils/antenna-scope.util';
import {
  computeTally,
  parseOpenRules,
  resolveApplyTarget,
  resolveVoteSettings,
  suggestedTarget,
  VOTE_OUTCOME_LABELS,
  type Tally,
  type VoteOutcome,
} from './project-votes-policy';
import { cancelOrphanProjectVotes } from './project-votes-sync';

const NOTIFY_BATCH = 25;
const BUREAU: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.SYSTEM_ADMIN];
const ADMINS: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.SYSTEM_ADMIN, UserRole.ANTENNA_ADMIN];

type SessionRow = Prisma.VoteSessionGetPayload<{
  include: { project: { select: typeof PROJECT_SELECT } };
}>;

const PROJECT_SELECT = {
  id: true,
  title: true,
  summary: true,
  status: true,
  antennaId: true,
  currency: true,
  budgetAmount: true,
  locationText: true,
  startDate: true,
  endDate: true,
  coverImageFile: { select: { url: true } },
} satisfies Prisma.ProjectSelect;

@Injectable()
export class ProjectVotesService {
  private readonly logger = new Logger(ProjectVotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly projectFinance: ProjectFinanceService,
    private readonly eligibility: ProjectVoteEligibilityService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  // ─── Utilitaires ───────────────────────────────────────────────────────────

  private async logAudit(action: AuditAction, user: AuthUser, entityId: string, details: Record<string, string | number | boolean | null>) {
    if (!this.audit) return;
    try {
      await this.audit.log({ associationId: user.associationId, actorUserId: user.id, action, entity: 'VoteSession', entityId, details });
    } catch (err) {
      this.logger.warn(`Audit vote non enregistré : ${(err as Error)?.message ?? err}`);
    }
  }

  private assertBureau(user: AuthUser) {
    if (!BUREAU.includes(user.role)) throw new ForbiddenException('Action réservée au bureau (Super Admin).');
  }

  /** Électeurs : membres ACTIFS de l'association, restreints à l'antenne du vote s'il y en a une. */
  private electorateWhere(associationId: string, antennaId: string | null): Prisma.UserWhereInput {
    return {
      associationId,
      role: UserRole.MEMBER,
      status: UserStatus.ACTIVE,
      deletedAt: null,
      ...(antennaId
        ? { memberships: { some: { antennaId, status: { notIn: ['REJECTED', 'SUSPENDED'] }, leftAt: null } } }
        : {}),
    };
  }

  private async settings(associationId: string) {
    const row = await this.prisma.associationSetting.findUnique({
      where: { associationId_key: { associationId, key: 'projects.memberVote' } },
      select: { value: true },
    });
    return resolveVoteSettings(row?.value);
  }

  private async resultsVisibility(associationId: string) {
    return (await this.settings(associationId)).resultsVisibility;
  }

  /** Clôture (idempotente) les votes ouverts dont l'échéance est dépassée. Appelée à la lecture, sans cron. */
  async closeExpired(associationId: string): Promise<void> {
    await cancelOrphanProjectVotes(this.prisma, associationId);
    const due = await this.prisma.voteSession.findMany({
      where: { associationId, status: VoteSessionStatus.OPEN, endsAt: { lt: new Date() }, projectId: { not: null } },
      select: { id: true, title: true },
      take: 50,
    });
    for (const s of due) {
      const res = await this.prisma.voteSession.updateMany({
        where: { id: s.id, status: VoteSessionStatus.OPEN },
        data: { status: VoteSessionStatus.CLOSED, closedAt: new Date() },
      });
      if (res.count === 1) void this.notifyBureauClosed(associationId, s.title).catch(() => undefined);
    }
  }

  // ─── Dépouillement ─────────────────────────────────────────────────────────

  /**
   * Nombre d'inscrits d'un vote : en direct tant qu'il est ouvert, puis FIGÉ à la clôture (sinon de nouvelles
   * inscriptions faisaient passer un vote « Approuvé » à « Quorum non atteint » avant même la décision).
   */
  private async electorateOf(s: SessionRow): Promise<number> {
    const where = this.electorateWhere(s.associationId, s.antennaId);
    if (s.status === VoteSessionStatus.OPEN) {
      return this.eligibility.countEligible(s.associationId, s.antennaId, where, s.maxLateMonths);
    }
    if (s.electorateSnapshot !== null) return s.electorateSnapshot;

    const closedAt = s.closedAt ?? s.endsAt ?? new Date();
    const asOf = s.endsAt && s.endsAt < closedAt ? s.endsAt : closedAt;
    const value = await this.eligibility.countEligibleAt(s.associationId, where, s.maxLateMonths, asOf);
    await this.prisma.voteSession.updateMany({
      where: { id: s.id, electorateSnapshot: null },
      data: { electorateSnapshot: value },
    });
    return value;
  }

  private async tallies(sessions: SessionRow[]) {
    const out = new Map<string, Tally>();
    if (sessions.length === 0) return out;
    const ids = sessions.map((s) => s.id);
    const grouped = await this.prisma.projectVoteBallot.groupBy({
      by: ['voteSessionId', 'choice'],
      where: { voteSessionId: { in: ids } },
      _count: { _all: true },
    });
    const sizes = await Promise.all(sessions.map((s) => this.electorateOf(s)));
    sessions.forEach((s, i) => {
      const count = (c: VoteChoice) => grouped.find((g) => g.voteSessionId === s.id && g.choice === c)?._count._all ?? 0;
      out.set(
        s.id,
        computeTally({
          yes: count(VoteChoice.YES),
          no: count(VoteChoice.NO),
          abstain: count(VoteChoice.ABSTAIN),
          electorate: sizes[i],
          quorumPercent: s.quorumPercent !== null ? Number(s.quorumPercent) : null,
          approvalPercent: s.approvalPercent !== null ? Number(s.approvalPercent) : 50,
        }),
      );
    });
    return out;
  }

  private async present(user: AuthUser, rows: SessionRow[], opts: { admin: boolean }) {
    const [tallies, visibility, voted, eligibilities] = await Promise.all([
      this.tallies(rows),
      this.resultsVisibility(user.associationId),
      user.role === UserRole.MEMBER && rows.length
        ? this.prisma.projectVoteParticipation.findMany({
            where: { voteSessionId: { in: rows.map((r) => r.id) }, voterUserId: user.id },
            select: { voteSessionId: true },
          })
        : Promise.resolve([] as Array<{ voteSessionId: string }>),
      // Motif d'inéligibilité (retard de cotisation) affiché AVANT le clic ; sans condition : aucune requête.
      user.role === UserRole.MEMBER
        ? Promise.all(rows.map((r) => this.eligibility.canVote(user.associationId, user.id, r.maxLateMonths)))
        : Promise.resolve([] as Array<{ ok: boolean; lateMonths: number; max: number | null }>),
    ]);
    const votedIds = new Set(voted.map((v) => v.voteSessionId));

    return rows.map((r, idx) => {
      const elig = eligibilities[idx];
      const tally = tallies.get(r.id) as Tally;
      const open = r.status === VoteSessionStatus.OPEN;
      // Membres : en AFTER_CLOSE, ni décompte ni classement tant que le vote est ouvert (la participation reste visible).
      const hideResults = !opts.admin && open && visibility === 'AFTER_CLOSE';
      return {
        id: r.id,
        title: r.title,
        description: r.description,
        status: r.status,
        startsAt: r.startsAt ? r.startsAt.toISOString() : null,
        endsAt: r.endsAt ? r.endsAt.toISOString() : null,
        closedAt: r.closedAt ? r.closedAt.toISOString() : null,
        publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
        rules: {
          quorumPercent: r.quorumPercent !== null ? Number(r.quorumPercent) : null,
          approvalPercent: r.approvalPercent !== null ? Number(r.approvalPercent) : 50,
          allowAbstain: r.allowAbstain,
          maxLateMonths: r.maxLateMonths,
          resultsVisibility: visibility,
        },
        myEligibility: elig
          ? { ok: elig.ok, lateMonths: elig.lateMonths, max: elig.max, reason: elig.ok || elig.max === null ? null : lateReason(elig.lateMonths, elig.max) }
          : null,
        hasVoted: votedIds.has(r.id),
        project: r.project
          ? {
              id: r.project.id,
              title: r.project.title,
              summary: r.project.summary,
              status: r.project.status,
              currency: r.project.currency,
              budget: r.project.budgetAmount !== null ? Number(r.project.budgetAmount) : null,
              locationText: r.project.locationText,
              startDate: r.project.startDate ? r.project.startDate.toISOString() : null,
              endDate: r.project.endDate ? r.project.endDate.toISOString() : null,
              coverUrl: r.project.coverImageFile?.url ?? null,
            }
          : null,
        resultsHidden: hideResults,
        tally: hideResults
          ? { electorate: tally.electorate, voters: tally.voters, participationPercent: tally.participationPercent, quorumPercent: tally.quorumPercent, quorumReached: tally.quorumReached }
          : tally,
        outcome: open ? null : { code: tally.outcome, label: VOTE_OUTCOME_LABELS[tally.outcome], suggestedTarget: suggestedTarget(tally.outcome) },
        canApply:
          opts.admin && BUREAU.includes(user.role) && r.status === VoteSessionStatus.CLOSED && r.project?.status === ProjectStatus.MEMBER_APPROVAL_PENDING,
      };
    });
  }

  private readonly sessionInclude = { project: { select: PROJECT_SELECT } } satisfies Prisma.VoteSessionInclude;

  // ─── Lecture ───────────────────────────────────────────────────────────────

  /** Votes à afficher à un membre : en cours (projet toujours « à valider par les membres ») + récemment terminés. */
  async listMine(user: AuthUser) {
    if (user.role !== UserRole.MEMBER) return [];
    await this.closeExpired(user.associationId);
    const antennas = resolveAntennaScope(user) ?? [];
    const since = new Date(Date.now() - 60 * 86_400_000);
    const rows = await this.prisma.voteSession.findMany({
      where: {
        associationId: user.associationId,
        projectId: { not: null },
        AND: [
          { OR: [{ antennaId: null }, { antennaId: { in: antennas } }] },
          {
            OR: [
              { status: VoteSessionStatus.OPEN, project: { status: ProjectStatus.MEMBER_APPROVAL_PENDING } },
              { status: { in: [VoteSessionStatus.CLOSED, VoteSessionStatus.PUBLISHED] }, closedAt: { gte: since } },
            ],
          },
        ],
      },
      orderBy: [{ status: 'asc' }, { endsAt: 'asc' }],
      take: 30,
      include: this.sessionInclude,
    });
    return this.present(user, rows, { admin: false });
  }

  async listAdmin(user: AuthUser, status?: string) {
    if (!ADMINS.includes(user.role)) throw new ForbiddenException('Accès réservé aux administrateurs.');
    await this.closeExpired(user.associationId);
    const scope = user.role === UserRole.ANTENNA_ADMIN ? resolveAntennaScope(user) ?? [] : undefined;
    const rows = await this.prisma.voteSession.findMany({
      where: {
        associationId: user.associationId,
        projectId: { not: null },
        ...(scope ? { OR: [{ antennaId: null }, { antennaId: { in: scope } }] } : {}),
        ...(status && (Object.values(VoteSessionStatus) as string[]).includes(status) ? { status: status as VoteSessionStatus } : {}),
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 50,
      include: this.sessionInclude,
    });
    return this.present(user, rows, { admin: true });
  }

  /** Dernier vote d'un projet (panneau de la fiche projet). */
  async forProject(user: AuthUser, projectId: string) {
    await this.closeExpired(user.associationId);
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, associationId: user.associationId, ...(user.role === UserRole.MEMBER ? { isPublicToMembers: true } : {}) },
      select: { id: true, status: true, antennaId: true },
    });
    if (!project) throw new NotFoundException('Projet introuvable.');
    if (user.role === UserRole.MEMBER) {
      const antennas = resolveAntennaScope(user) ?? [];
      if (project.antennaId && !antennas.includes(project.antennaId)) return { session: null, canOpen: false };
    }
    const row = await this.prisma.voteSession.findFirst({
      where: { projectId, associationId: user.associationId },
      orderBy: [{ createdAt: 'desc' }],
      include: this.sessionInclude,
    });
    const [presented] = row ? await this.present(user, [row], { admin: ADMINS.includes(user.role) }) : [];
    const canOpen =
      BUREAU.includes(user.role) &&
      project.status === ProjectStatus.MEMBER_APPROVAL_PENDING &&
      !(row && (row.status === VoteSessionStatus.OPEN || row.status === VoteSessionStatus.CLOSED));
    return { session: presented ?? null, canOpen };
  }

  // ─── Ouverture ─────────────────────────────────────────────────────────────

  async open(user: AuthUser, projectId: string, body: Record<string, unknown>) {
    this.assertBureau(user);
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, associationId: user.associationId },
      select: { id: true, title: true, status: true, antennaId: true, summary: true },
    });
    if (!project) throw new NotFoundException('Projet introuvable.');
    if (project.status !== ProjectStatus.MEMBER_APPROVAL_PENDING) {
      throw new ConflictException('Le vote ne peut être ouvert que pour un projet « À valider par les membres ».');
    }
    const running = await this.prisma.voteSession.count({
      where: { projectId, status: { in: [VoteSessionStatus.OPEN, VoteSessionStatus.CLOSED] } },
    });
    if (running > 0) throw new ConflictException('Un vote est déjà en cours (ou clos et en attente de décision) pour ce projet.');

    const rules = parseOpenRules(body, await this.settings(user.associationId), new Date());
    const electorate = await this.eligibility.countEligible(
      user.associationId,
      project.antennaId,
      this.electorateWhere(user.associationId, project.antennaId),
      rules.maxLateMonths,
    );
    if (electorate === 0) {
      throw new BadRequestException(
        rules.maxLateMonths === null ? 'Aucun membre actif ne peut voter pour ce projet.' : 'Aucun membre actif ne remplit la condition de cotisation de ce vote.',
      );
    }
    const now = new Date();
    const created = await this.prisma.voteSession.create({
      data: {
        associationId: user.associationId,
        antennaId: project.antennaId,
        projectId,
        title: `Vote des membres : ${project.title}`.slice(0, 200),
        description: rules.description ?? project.summary ?? null,
        status: VoteSessionStatus.OPEN,
        startsAt: now,
        endsAt: rules.endsAt,
        quorumPercent: rules.quorumPercent,
        approvalPercent: rules.approvalPercent,
        allowAbstain: rules.allowAbstain,
        maxLateMonths: rules.maxLateMonths,
        createdByUserId: user.id,
        publishedAt: null,
      },
      include: this.sessionInclude,
    });

    await this.logAudit(AuditAction.CREATE_VOTE_SESSION, user, created.id, { projectId, endsAt: rules.endsAt.toISOString(), electorate, maxLateMonths: rules.maxLateMonths });
    void this.notifyElectorate(created.associationId, created.antennaId, {
      title: '🗳️ Vote ouvert',
      message: `Le projet « ${project.title} » est soumis à votre approbation. Donnez votre avis avant le ${rules.endsAt.toLocaleDateString('fr-FR')}.`,
      push: `« ${project.title} » : votez maintenant.`,
      type: NotificationType.PROJECT_VOTE_OPEN,
      projectId,
      maxLateMonths: rules.maxLateMonths,
    }).catch((e) => this.logger.warn(`Notification vote non envoyée : ${(e as Error)?.message ?? e}`));

    const [presented] = await this.present(user, [created], { admin: true });
    return presented;
  }

  // ─── Vote ──────────────────────────────────────────────────────────────────

  async cast(user: AuthUser, sessionId: string, body: Record<string, unknown>) {
    if (user.role !== UserRole.MEMBER) throw new ForbiddenException('Seuls les membres votent (les administrateurs ne sont pas votants).');
    await this.closeExpired(user.associationId);

    const choice = body.choice;
    if (choice !== VoteChoice.YES && choice !== VoteChoice.NO && choice !== VoteChoice.ABSTAIN) {
      throw new BadRequestException('Choix invalide : YES, NO ou ABSTAIN.');
    }

    const session = await this.prisma.voteSession.findFirst({
      where: { id: sessionId, associationId: user.associationId, projectId: { not: null } },
      select: {
        id: true,
        antennaId: true,
        status: true,
        startsAt: true,
        endsAt: true,
        allowAbstain: true,
        maxLateMonths: true,
        project: { select: { status: true } },
      },
    });
    if (!session) throw new NotFoundException('Vote introuvable.');
    const now = new Date();
    if (session.status !== VoteSessionStatus.OPEN || (session.endsAt && session.endsAt < now) || (session.startsAt && session.startsAt > now)) {
      throw new ConflictException("Ce vote n'est pas ouvert.");
    }
    if (session.project?.status !== ProjectStatus.MEMBER_APPROVAL_PENDING) {
      throw new ConflictException("Ce projet n'est plus soumis au vote des membres.");
    }
    if (choice === VoteChoice.ABSTAIN && !session.allowAbstain) throw new BadRequestException("L'abstention n'est pas autorisée pour ce vote.");

    const eligible = await this.prisma.user.count({
      where: { id: user.id, ...this.electorateWhere(user.associationId, session.antennaId) },
    });
    if (eligible !== 1) throw new ForbiddenException("Vous ne faites pas partie des votants de ce projet.");
    const elig = await this.eligibility.canVote(user.associationId, user.id, session.maxLateMonths);
    if (!elig.ok) throw new ForbiddenException(lateReason(elig.lateMonths, elig.max as number));

    try {
      // Émargement et bulletin dans UNE transaction, sans AUCUN lien entre eux (anonymat).
      await this.prisma.$transaction(async (tx) => {
        await tx.projectVoteParticipation.create({ data: { voteSessionId: sessionId, voterUserId: user.id } });
        await tx.projectVoteBallot.create({ data: { voteSessionId: sessionId, choice } });
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException('Vous avez déjà voté pour ce projet.');
      }
      throw err;
    }
    // Audit SANS le choix (le secret du vote est préservé).
    await this.logAudit(AuditAction.CAST_VOTE, user, sessionId, { cast: true });
    return { ok: true, hasVoted: true };
  }

  // ─── Clôture / annulation / décision ───────────────────────────────────────

  async close(user: AuthUser, sessionId: string) {
    this.assertBureau(user);
    const s = await this.loadOwn(user, sessionId);
    const res = await this.prisma.voteSession.updateMany({
      where: { id: s.id, associationId: user.associationId, status: VoteSessionStatus.OPEN },
      data: { status: VoteSessionStatus.CLOSED, closedAt: new Date() },
    });
    if (res.count !== 1) throw new ConflictException('Ce vote est déjà clos.');
    await this.logAudit(AuditAction.UPDATE, user, s.id, { action: 'VOTE_CLOSE' });
    return this.one(user, s.id);
  }

  async cancel(user: AuthUser, sessionId: string) {
    this.assertBureau(user);
    const s = await this.loadOwn(user, sessionId);
    const res = await this.prisma.voteSession.updateMany({
      where: { id: s.id, associationId: user.associationId, status: VoteSessionStatus.OPEN },
      data: { status: VoteSessionStatus.CANCELLED, closedAt: new Date() },
    });
    if (res.count !== 1) throw new ConflictException('Seul un vote en cours peut être annulé.');
    await this.logAudit(AuditAction.UPDATE, user, s.id, { action: 'VOTE_CANCEL' });
    return { ok: true };
  }

  /** Applique la décision du bureau au projet (CLOSED → PUBLISHED, réservé atomiquement). */
  async apply(user: AuthUser, sessionId: string, body: Record<string, unknown>) {
    this.assertBureau(user);
    const s = await this.loadOwn(user, sessionId);
    if (!s.projectId) throw new NotFoundException('Vote introuvable.');
    if (s.status !== VoteSessionStatus.CLOSED) throw new ConflictException('La décision ne peut être appliquée que sur un vote clos.');

    const comment = typeof body.comment === 'string' && body.comment.trim() ? body.comment.trim().slice(0, 500) : null;
    const tally = (await this.tallies([s])).get(s.id) as Tally;
    const target = resolveApplyTarget(tally.outcome, body.target, comment);

    // Réservation atomique : un second clic / un autre administrateur reçoit un 409.
    const reserved = await this.prisma.voteSession.updateMany({
      where: { id: s.id, associationId: user.associationId, status: VoteSessionStatus.CLOSED },
      data: { status: VoteSessionStatus.PUBLISHED, publishedAt: new Date() },
    });
    if (reserved.count !== 1) throw new ConflictException('La décision de ce vote a déjà été appliquée.');

    const note = `Vote des membres : ${VOTE_OUTCOME_LABELS[tally.outcome]} (${tally.yes} pour, ${tally.no} contre, ${tally.abstain} abst.).${comment ? ` ${comment}` : ''}`;
    try {
      await this.projectFinance.changeStatus(user, s.projectId, target, note);
    } catch (err) {
      // Échec (transition refusée, projet modifié entre-temps…) : on rend le vote à l'état « clos ».
      await this.prisma.voteSession.updateMany({
        where: { id: s.id, status: VoteSessionStatus.PUBLISHED },
        data: { status: VoteSessionStatus.CLOSED, publishedAt: null },
      });
      throw err;
    }

    const title = s.project?.title ?? 'le projet';
    void this.notifyElectorate(s.associationId, s.antennaId, {
      title: '🗳️ Résultat du vote',
      message:
        target === 'APPROVED'
          ? `Le projet « ${title} » a été approuvé. Merci d'avoir voté !`
          : `Le vote sur « ${title} » est terminé : le projet n'a pas été retenu en l'état.`,
      push: `Résultat du vote : « ${title} ».`,
      type: NotificationType.PROJECT_VOTE_CLOSED,
      projectId: s.projectId,
    }).catch((e) => this.logger.warn(`Notification résultat non envoyée : ${(e as Error)?.message ?? e}`));

    await this.logAudit(AuditAction.UPDATE, user, s.id, { action: 'VOTE_APPLY', target, outcome: tally.outcome });
    return { ok: true, target, outcome: tally.outcome, projectId: s.projectId };
  }

  // ─── Helpers privés ────────────────────────────────────────────────────────

  private async loadOwn(user: AuthUser, sessionId: string): Promise<SessionRow> {
    const s = await this.prisma.voteSession.findFirst({
      where: { id: sessionId, associationId: user.associationId, projectId: { not: null } },
      include: this.sessionInclude,
    });
    if (!s) throw new NotFoundException('Vote introuvable.');
    return s;
  }

  private async one(user: AuthUser, sessionId: string) {
    const s = await this.loadOwn(user, sessionId);
    const [presented] = await this.present(user, [s], { admin: true });
    return presented;
  }

  private async notifyElectorate(
    associationId: string,
    antennaId: string | null,
    n: { title: string; message: string; push: string; type: NotificationType; projectId: string; maxLateMonths?: number | null },
  ) {
    if (!this.notifications) return;
    if (process.env.PROJECT_VOTES_NOTIFICATIONS_ENABLED === 'false') return;
    // Ouverture : seuls les électeurs ÉLIGIBLES sont sollicités ; résultat : toute l'antenne est informée.
    const ids = await this.eligibility.eligibleIds(associationId, this.electorateWhere(associationId, antennaId), n.maxLateMonths ?? null, 5000);
    const members = ids.map((id) => ({ id }));
    for (let i = 0; i < members.length; i += NOTIFY_BATCH) {
      await Promise.allSettled(
        members.slice(i, i + NOTIFY_BATCH).map((m) =>
          this.notifications!.createForUserWithPush({
            associationId,
            userId: m.id,
            type: n.type,
            title: n.title,
            message: n.message,
            metadata: { url: '/member/project-votes', projectId: n.projectId },
            pushTitle: n.title,
            pushBody: n.push,
          }),
        ),
      );
    }
  }

  private async notifyBureauClosed(associationId: string, title: string) {
    if (!this.notifications) return;
    if (process.env.PROJECT_VOTES_NOTIFICATIONS_ENABLED === 'false') return;
    await this.notifications.notifySuperAdminsWithPush(
      associationId,
      `Le vote « ${title} » est terminé : appliquez la décision au projet.`,
      NotificationType.PROJECT_VOTE_CLOSED,
      '🗳️ Vote terminé',
    );
  }
}
