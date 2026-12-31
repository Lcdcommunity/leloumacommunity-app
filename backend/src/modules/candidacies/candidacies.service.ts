// backend/src/modules/candidacies/candidacies.service.ts
// v+ — 🆕 Rattrapage facultatif des mois d'avant l'inscription (`coversPriorMonths`, cf. contribution-lateness.util.ts).
//
// v1.0 — 🆕 Candidatures aux élections.
//   • Membre : voit les scrutins ouverts aux candidatures, candidate à un poste, retire sa candidature.
//   • Super admin : bouton ouvrir / fermer + date limite, validation ou refus (e-mail), liste électorale,
//     annonce des résultats (e-mail aux candidats, message sur l'accueil de tous).
//   Une candidature validée crée l'`ElectionCandidate` habituel : le vote et les résultats ne changent pas.
//
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  AuditAction,
  CandidacyStatus,
  ContributionPurpose,
  ContributionStatus,
  ElectionStatus,
  NotificationType,
  Prisma,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ElectionsService } from '../elections/elections.service';
import { ElectionEligibilityService } from '../elections/election-eligibility.service';
import { closeExpiredElections } from '../elections/elections-policy';
import { lateMonthsOf } from '../../common/utils/contribution-lateness.util';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { ElectionMail, ElectionMailerService } from './election-mailer.service';
import {
  AnnouncedPosition,
  candidaciesAreOpen,
  candidacyMaxLate,
  leaders,
  validateDeadline,
} from './candidacy-policy';

const ANNOUNCEMENT_SETTING = 'elections.announcement';
const DEFAULT_ANNOUNCEMENT_DAYS = 14;
const BATCH = 10;

@Injectable()
export class CandidaciesService {
  private readonly logger = new Logger(CandidaciesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly elections: ElectionsService,
    private readonly eligibility: ElectionEligibilityService,
    private readonly mailer: ElectionMailerService,
  ) {}

  /* ───────────────────────── Membre ───────────────────────── */

  /** Scrutins dont les candidatures sont ouvertes. Liste vide = rien à afficher (bouton désactivé). */
  async openForMember(user: AuthUser) {
    if (user.role !== UserRole.MEMBER) return [];
    const elections = await this.prisma.election.findMany({
      where: {
        associationId: user.associationId,
        status: ElectionStatus.DRAFT,
        candidaciesOpen: true,
        candidaciesEndAt: { gt: new Date() },
      },
      orderBy: { candidaciesEndAt: 'asc' },
      include: {
        positions: { orderBy: { order: 'asc' }, select: { id: true, title: true } },
        candidacies: { where: { userId: user.id } },
      },
    });
    if (elections.length === 0) return [];

    const [late, me] = await Promise.all([
      this.eligibility.lateMonthsForUser(user.associationId, user.id),
      this.prisma.user.findUnique({ where: { id: user.id }, select: { profilePhoto: { select: { url: true } } } }),
    ]);
    return elections.map((e) => {
      const mine = e.candidacies[0] ?? null;
      const max = candidacyMaxLate(e.maxLateMonths);
      return {
        electionId: e.id,
        title: e.title,
        description: e.description,
        endsAt: e.candidaciesEndAt,
        positions: e.positions,
        eligible: late <= max,
        hasPhoto: !!me?.profilePhoto?.url,
        lateMonths: late,
        mine: mine && {
          id: mine.id,
          positionId: mine.positionId,
          status: mine.status,
          motivation: mine.motivation,
          rejectionReason: mine.rejectionReason,
        },
      };
    });
  }

  async apply(user: AuthUser, positionId: string, motivation?: string) {
    if (user.role !== UserRole.MEMBER) {
      throw new ForbiddenException('Seuls les membres déposent une candidature.');
    }
    const position = await this.prisma.electionPosition.findFirst({
      where: { id: positionId, election: { associationId: user.associationId } },
      include: { election: true },
    });
    if (!position) throw new NotFoundException('Poste introuvable.');
    const election = position.election;
    if (!candidaciesAreOpen(election)) throw new BadRequestException('Les candidatures sont fermées pour ce scrutin.');

    const late = await this.eligibility.lateMonthsForUser(user.associationId, user.id);
    if (late > candidacyMaxLate(election.maxLateMonths)) {
      throw new ForbiddenException(`Mettez vos cotisations à jour pour candidater (retard : ${late} mois).`);
    }

    const existing = await this.prisma.electionCandidacy.findUnique({
      where: { electionId_userId: { electionId: election.id, userId: user.id } },
    });
    if (existing && existing.status !== CandidacyStatus.WITHDRAWN) {
      throw new ConflictException(
        existing.status === CandidacyStatus.REJECTED
          ? 'Votre candidature à ce scrutin a été refusée.'
          : 'Vous avez déjà une candidature pour ce scrutin.',
      );
    }
    // Déjà ajouté directement par le super admin.
    const alreadyCandidate = await this.prisma.electionCandidate.findFirst({
      where: { userId: user.id, position: { electionId: election.id } },
      select: { id: true },
    });
    if (alreadyCandidate) throw new ConflictException('Vous êtes déjà sur la liste des candidats de ce scrutin.');

    const data = {
      positionId,
      motivation: motivation?.trim() || null,
      status: CandidacyStatus.PENDING,
      rejectionReason: null,
      reviewedAt: null,
      reviewedByUserId: null,
    };
    const candidacy = await this.prisma.electionCandidacy.upsert({
      where: { electionId_userId: { electionId: election.id, userId: user.id } },
      create: { electionId: election.id, userId: user.id, ...data },
      update: data,
    });

    void this.notifySuperAdmins(user, position.title, election.title).catch((e) =>
      this.logger.warn(`Super admin non prévenu : ${(e as Error).message}`),
    );
    return { id: candidacy.id, status: candidacy.status };
  }

  /** Retrait par le membre, tant que les candidatures sont ouvertes. */
  async withdraw(user: AuthUser, id: string) {
    const candidacy = await this.prisma.electionCandidacy.findFirst({
      where: { id, userId: user.id },
      include: { election: true },
    });
    if (!candidacy) throw new NotFoundException('Candidature introuvable.');
    if (!candidaciesAreOpen(candidacy.election)) {
      throw new BadRequestException('Les candidatures sont fermées : contactez un administrateur.');
    }
    if (candidacy.status !== CandidacyStatus.PENDING && candidacy.status !== CandidacyStatus.APPROVED) {
      throw new BadRequestException('Cette candidature ne peut plus être retirée.');
    }
    await this.prisma.$transaction([
      this.prisma.electionCandidate.deleteMany({ where: { positionId: candidacy.positionId, userId: user.id } }),
      this.prisma.electionCandidacy.update({ where: { id }, data: { status: CandidacyStatus.WITHDRAWN } }),
    ]);
    return { ok: true };
  }

  /**
   * Page « Les candidats », avant le jour du vote : scrutins en cours, et brouillons dont les candidatures ont
   * été lancées ou la date de vote fixée. Uniquement nom, photo, antenne et motivation.
   */
  async publicCandidates(user: AuthUser) {
    if (!user.associationId) return [];
    await closeExpiredElections(this.prisma, user.associationId);
    const elections = await this.prisma.election.findMany({
      where: {
        associationId: user.associationId,
        OR: [
          { status: ElectionStatus.OPEN },
          { status: ElectionStatus.DRAFT, candidaciesEndAt: { not: null } },
          { status: ElectionStatus.DRAFT, startsAt: { not: null } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        positions: {
          orderBy: { order: 'asc' },
          include: {
            candidates: {
              where: { user: { status: UserStatus.ACTIVE, deletedAt: null } },
              include: {
                user: {
                  select: {
                    firstName: true,
                    lastName: true,
                    profilePhoto: { select: { url: true } },
                    memberships: { orderBy: { isPrimary: 'desc' }, take: 1, select: { antenna: { select: { name: true } } } },
                  },
                },
              },
            },
          },
        },
      },
    });

    return elections
      .filter((e) => e.positions.some((p) => p.candidates.length > 0))
      .map((e) => ({
        electionId: e.id,
        title: e.title,
        startsAt: e.startsAt,
        voting: e.status === ElectionStatus.OPEN,
        /** Candidatures encore ouvertes : d'autres noms peuvent arriver. */
        provisional: candidaciesAreOpen(e),
        positions: e.positions.map((p) => ({
          id: p.id,
          title: p.title,
          candidates: p.candidates
            .map((c) => ({
              id: c.id,
              name: `${c.user.firstName} ${c.user.lastName}`,
              photoUrl: c.photoUrl ?? c.user.profilePhoto?.url ?? null,
              antenna: c.user.memberships[0]?.antenna?.name ?? null,
              motivation: c.bio,
              isMe: c.userId === user.id,
            }))
            // Ordre alphabétique : aucun candidat n'est mis en avant.
            .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
        })),
      }));
  }

  /* ───────────────────────── Super admin : ouverture et validation ───────────────────────── */

  private async election(user: AuthUser, electionId: string) {
    await closeExpiredElections(this.prisma, user.associationId);
    const election = await this.prisma.election.findFirst({
      where: { id: electionId, associationId: user.associationId },
    });
    if (!election) throw new NotFoundException('Élection introuvable.');
    return election;
  }

  async setOpen(user: AuthUser, electionId: string, open: boolean, endsAt?: string) {
    const election = await this.election(user, electionId);
    if (election.status !== ElectionStatus.DRAFT) {
      throw new BadRequestException('Les candidatures ne se gèrent que sur un scrutin en brouillon.');
    }
    const deadline = endsAt ? new Date(endsAt) : election.candidaciesEndAt;
    if (open) {
      const error = validateDeadline(deadline, election.startsAt);
      if (error) throw new BadRequestException(error);
      const positions = await this.prisma.electionPosition.count({ where: { electionId } });
      if (positions === 0) throw new BadRequestException('Créez au moins un poste avant d’ouvrir les candidatures.');
    }
    const updated = await this.prisma.election.update({
      where: { id: electionId },
      data: { candidaciesOpen: open, candidaciesEndAt: deadline },
      select: { id: true, title: true, candidaciesOpen: true, candidaciesEndAt: true },
    });
    await this.audit(user, electionId, { candidacies: open ? 'open' : 'closed' });

    if (open && !election.candidaciesOpen) {
      void this.notifyMembers(user.associationId, {
        title: '🙋 Candidatures ouvertes',
        message: `Vous pouvez candidater pour « ${updated.title} » jusqu'au ${frDate(updated.candidaciesEndAt!)}.`,
        url: '/member/elections',
      }).catch((e) => this.logger.warn(`Ouverture des candidatures non annoncée : ${(e as Error).message}`));
    }
    return updated;
  }

  async listForAdmin(user: AuthUser, electionId: string) {
    const election = await this.election(user, electionId);
    const rows = await this.prisma.electionCandidacy.findMany({
      where: { electionId, status: { not: CandidacyStatus.WITHDRAWN } },
      orderBy: { createdAt: 'asc' },
      include: {
        position: { select: { title: true, order: true } },
        user: {
          select: {
            firstName: true,
            lastName: true,
            profilePhoto: { select: { url: true } },
          },
        },
      },
    });
    const max = candidacyMaxLate(election.maxLateMonths);
    return Promise.all(
      rows.map(async (c) => {
        const late = await this.eligibility.lateMonthsForUser(user.associationId, c.userId);
        return {
          id: c.id,
          name: `${c.user.firstName} ${c.user.lastName}`,
          photoUrl: c.user.profilePhoto?.url ?? null,
          positionTitle: c.position.title,
          motivation: c.motivation,
          status: c.status,
          rejectionReason: c.rejectionReason,
          lateMonths: late,
          upToDate: late <= max,
        };
      }),
    );
  }

  private async decidable(user: AuthUser, id: string) {
    const candidacy = await this.prisma.electionCandidacy.findFirst({
      where: { id, election: { associationId: user.associationId } },
      include: {
        election: true,
        position: { select: { title: true } },
        user: { select: { id: true, firstName: true, email: true, status: true, deletedAt: true } },
      },
    });
    if (!candidacy) throw new NotFoundException('Candidature introuvable.');
    if (candidacy.election.status !== ElectionStatus.DRAFT) {
      throw new BadRequestException('Le scrutin n’est plus en préparation.');
    }
    return candidacy;
  }

  async approve(user: AuthUser, id: string) {
    const c = await this.decidable(user, id);
    if (c.user.status !== UserStatus.ACTIVE || c.user.deletedAt) {
      throw new BadRequestException("Le compte de ce candidat n'est pas actif.");
    }
    const late = await this.eligibility.lateMonthsForUser(user.associationId, c.userId);
    if (late > candidacyMaxLate(c.election.maxLateMonths)) {
      throw new BadRequestException(`Ce membre n'est pas à jour de ses cotisations (${late} mois de retard).`);
    }

    await this.prisma.$transaction(async (tx) => {
      const res = await tx.electionCandidacy.updateMany({
        where: { id, status: { in: [CandidacyStatus.PENDING, CandidacyStatus.REJECTED] } },
        data: { status: CandidacyStatus.APPROVED, rejectionReason: null, reviewedAt: new Date(), reviewedByUserId: user.id },
      });
      if (res.count !== 1) throw new ConflictException('Cette candidature vient de changer : rechargez.');
      await tx.electionCandidate.upsert({
        where: { positionId_userId: { positionId: c.positionId, userId: c.userId } },
        create: { positionId: c.positionId, userId: c.userId, bio: c.motivation },
        update: {},
      });
    });
    await this.audit(user, c.electionId, { candidacy: 'approved', userId: c.userId });

    const { appName, baseUrl } = await this.brand(user.associationId);
    await this.tell(user.associationId, c.user, {
      title: '✅ Candidature acceptée',
      message: `Votre candidature au poste « ${c.position.title} » est validée.`,
      mail: {
        subject: `Votre candidature est validée - ${appName}`,
        appName,
        icon: '✅',
        color: '#059669',
        title: 'Candidature acceptée',
        paragraphs: [
          `Bonjour ${c.user.firstName},`,
          `Votre candidature au poste « ${c.position.title} » pour « ${c.election.title} » est validée. Vous figurez sur la liste des candidats.`,
          'Bonne campagne !',
        ],
        button: { label: 'Voir les élections', url: `${baseUrl}/member/elections` },
      },
    });
    return { ok: true };
  }

  async reject(user: AuthUser, id: string, reason?: string) {
    const c = await this.decidable(user, id);
    const cleanReason = reason?.trim() || null;
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.electionCandidacy.updateMany({
        where: { id, status: { in: [CandidacyStatus.PENDING, CandidacyStatus.APPROVED] } },
        data: { status: CandidacyStatus.REJECTED, rejectionReason: cleanReason, reviewedAt: new Date(), reviewedByUserId: user.id },
      });
      if (res.count !== 1) throw new ConflictException('Cette candidature vient de changer : rechargez.');
      await tx.electionCandidate.deleteMany({ where: { positionId: c.positionId, userId: c.userId } });
    });
    await this.audit(user, c.electionId, { candidacy: 'rejected', userId: c.userId });

    const { appName } = await this.brand(user.associationId);
    await this.tell(user.associationId, c.user, {
      title: 'Candidature non retenue',
      message: `Votre candidature au poste « ${c.position.title} » n'a pas été retenue.${cleanReason ? ` Motif : ${cleanReason}` : ''}`,
      mail: {
        subject: `Votre candidature - ${appName}`,
        appName,
        icon: '📩',
        color: '#475569',
        title: 'Candidature non retenue',
        paragraphs: [
          `Bonjour ${c.user.firstName},`,
          `Votre candidature au poste « ${c.position.title} » pour « ${c.election.title} » n'a pas été retenue.`,
          ...(cleanReason ? [`Motif : ${cleanReason}`] : []),
          'Merci pour votre engagement.',
        ],
      },
    });
    return { ok: true };
  }

  /* ───────────────────────── Liste électorale ───────────────────────── */

  /** Membres actifs, séparés entre inscrits (à jour) et non inscrits. */
  async electoralList(user: AuthUser, electionId: string) {
    const election = await this.election(user, electionId);
    const [users, pricingRows] = await Promise.all([
      this.prisma.user.findMany({
        where: { associationId: user.associationId, role: UserRole.MEMBER, status: UserStatus.ACTIVE, deletedAt: null },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        select: {
          firstName: true,
          lastName: true,
          createdAt: true,
          contributions: {
            where: {
              status: ContributionStatus.VALIDATED,
              purpose: { in: [ContributionPurpose.REGULAR_QUOTA, ContributionPurpose.LATE_QUOTA] },
            },
            select: { monthReference: true, yearReference: true, coversPriorMonths: true, validatedAt: true, createdAt: true, amount: true },
          },
          memberships: { orderBy: { isPrimary: 'desc' }, take: 1, select: { antenna: { select: { name: true, defaultCurrency: true } } } },
        },
      }),
      this.prisma.pricing.findMany({ where: { associationId: user.associationId } }),
    ]);
    const price = new Map(pricingRows.map((p) => [p.currency as string, Number(p.monthlyQuota)]));
    // null = le scrutin n'impose aucune condition : tous les membres actifs votent.
    const max = election.maxLateMonths;

    const members = users.map((u) => {
      const antenna = u.memberships[0]?.antenna;
      const monthly = price.get(antenna?.defaultCurrency ?? 'EUR') || price.get('EUR') || 0;
      const late = lateMonthsOf(u.contributions, monthly, u.createdAt);
      return {
        name: `${u.lastName} ${u.firstName}`,
        antenna: antenna?.name ?? null,
        lateMonths: late,
        registered: max === null || late <= max,
      };
    });
    return { maxLateMonths: max, registered: members.filter((m) => m.registered).length, total: members.length, members };
  }

  /* ───────────────────────── Annonce des résultats ───────────────────────── */

  private async tally(user: AuthUser, electionId: string) {
    const results = await this.elections.getLiveResults(electionId, user.associationId, UserRole.SUPER_ADMIN);
    const candidates = await this.prisma.electionCandidate.findMany({
      where: { position: { electionId } },
      select: {
        id: true,
        userId: true,
        positionId: true,
        user: { select: { id: true, firstName: true, email: true, profilePhoto: { select: { url: true } } } },
      },
    });
    return { results, candidates };
  }

  /** Ce qui sera annoncé, avec les ex æquo à départager. */
  async announcementPreview(user: AuthUser, electionId: string) {
    const election = await this.election(user, electionId);
    const { results } = await this.tally(user, electionId);
    return {
      announcedAt: election.resultsAnnouncedAt,
      positions: results.map((p) => ({
        positionId: p.id,
        title: p.title,
        quorumReached: p.quorum.reached,
        leaders: leaders(p.results).map((r) => ({ candidateId: r.candidateId, name: r.name, votes: r.votes })),
      })),
    };
  }

  async announce(user: AuthUser, electionId: string, tieBreaks: Record<string, string> = {}) {
    const election = await this.election(user, electionId);
    if (election.status !== ElectionStatus.CLOSED && election.status !== ElectionStatus.ARCHIVED) {
      throw new BadRequestException('Clôturez le scrutin avant d’annoncer les résultats.');
    }
    const { results, candidates } = await this.tally(user, electionId);
    const userOf = new Map(candidates.map((c) => [c.id, c.userId]));

    const positions: AnnouncedPosition[] = results.map((p) => {
      const top = leaders(p.results);
      const chosen = top.length === 1 ? top[0] : top.find((r) => r.candidateId === tieBreaks[p.id]);
      return {
        positionId: p.id,
        title: p.title,
        winner: chosen
          ? {
              candidateId: chosen.candidateId,
              userId: userOf.get(chosen.candidateId) as string,
              name: chosen.name,
              photoUrl: chosen.photoUrl,
              votes: chosen.votes,
              percentage: Math.round(chosen.percentage * 10) / 10,
            }
          : null,
        tied: !chosen && top.length > 1 ? top.map((r) => r.name) : [],
      };
    });

    // Une seule annonce : les e-mails partis ne se rattrapent pas.
    const res = await this.prisma.election.updateMany({
      where: { id: electionId, resultsAnnouncedAt: null },
      data: { resultsAnnouncedAt: new Date(), announcedResults: positions as unknown as Prisma.InputJsonValue },
    });
    if (res.count !== 1) throw new ConflictException('Les résultats ont déjà été annoncés.');
    await this.audit(user, electionId, { results: 'announced' });

    void this.sendAnnouncement(user.associationId, election.title, positions, candidates).catch((e) =>
      this.logger.error(`Annonce incomplète : ${(e as Error).message}`),
    );
    return { ok: true, positions };
  }

  private async sendAnnouncement(
    associationId: string,
    title: string,
    positions: AnnouncedPosition[],
    candidates: Array<{ id: string; userId: string; positionId: string; user: { id: string; firstName: string; email: string | null } }>,
  ) {
    const { appName, baseUrl } = await this.brand(associationId);
    const button = { label: 'Voir les résultats', url: `${baseUrl}/member` };

    // Un élu à un poste n'a pas de message de réconfort pour un autre.
    const winners = new Set(positions.map((p) => p.winner?.userId).filter(Boolean));
    const done = new Set<string>();

    for (const c of candidates) {
      if (done.has(c.userId)) continue;
      const position = positions.find((p) => p.positionId === c.positionId);
      if (!position) continue;
      const won = winners.has(c.userId);
      if (!won && candidates.some((o) => o.userId === c.userId && winners.has(o.userId))) continue;
      // Poste sans vainqueur (égalité non départagée ou aucune voix) : ni élu ni battu, pas de message individuel.
      if (!won && !position.winner) continue;
      done.add(c.userId);

      const posts = positions.filter((p) => p.winner?.userId === c.userId).map((p) => `« ${p.title} »`).join(', ');
      await this.tell(associationId, c.user, {
        title: won ? '🏆 Félicitations, vous êtes élu(e) !' : 'Merci pour votre candidature',
        message: won
          ? `Vous avez été élu(e) au poste ${posts}. Bravo !`
          : `Vous n'avez pas été élu(e) cette fois au poste « ${position.title} ». Merci pour votre courage et votre engagement.`,
        mail: won
          ? {
              subject: `🎉 Félicitations, vous êtes élu(e) ! - ${appName}`,
              appName,
              icon: '🎉🏆🎊',
              color: '#B45309',
              title: `Félicitations ${c.user.firstName} !`,
              paragraphs: [
                `Vous avez été élu(e) au poste ${posts} à l'issue du scrutin « ${title} ».`,
                'Les membres vous ont accordé leur confiance. Nous vous souhaitons un excellent mandat !',
              ],
              button,
            }
          : {
              subject: `Merci pour votre candidature - ${appName}`,
              appName,
              icon: '🤝',
              color: '#2563EB',
              title: `Merci ${c.user.firstName}`,
              paragraphs: [
                `Cette fois, vous n'avez pas été élu(e) au poste « ${position.title} » (scrutin « ${title} »).`,
                'Vous présenter demandait du courage, et des membres vous ont fait confiance. Votre engagement compte pour l’association.',
                'Nous espérons vous retrouver au prochain scrutin.',
              ],
              button,
            },
      });
    }

    const names = positions.filter((p) => p.winner).map((p) => `${p.title} : ${p.winner!.name}`).join(' · ');
    await this.notifyMembers(associationId, {
      title: '🎉 Résultats des élections',
      message: names ? `Félicitations aux élus ! ${names}` : `Les résultats de « ${title} » sont annoncés.`,
      url: '/member',
    });
  }

  /** Message d'accueil : dernière annonce, pendant N jours (réglage `elections.announcement` {"days":14}). */
  async currentAnnouncement(user: AuthUser) {
    if (!user.associationId) return null;
    const row = await this.prisma.associationSetting.findUnique({
      where: { associationId_key: { associationId: user.associationId, key: ANNOUNCEMENT_SETTING } },
      select: { value: true },
    });
    const days = Number((row?.value as { days?: unknown } | null)?.days ?? DEFAULT_ANNOUNCEMENT_DAYS);
    if (!(days > 0)) return null;

    const election = await this.prisma.election.findFirst({
      where: {
        associationId: user.associationId,
        resultsAnnouncedAt: { gt: new Date(Date.now() - days * 86_400_000) },
      },
      orderBy: { resultsAnnouncedAt: 'desc' },
      select: { id: true, title: true, resultsAnnouncedAt: true, announcedResults: true },
    });
    if (!election) return null;
    const positions = (election.announcedResults ?? []) as unknown as AnnouncedPosition[];
    return {
      electionId: election.id,
      title: election.title,
      announcedAt: election.resultsAnnouncedAt,
      youWon: positions.some((p) => p.winner?.userId === user.id),
      positions: positions.map((p) => ({
        title: p.title,
        tied: p.tied,
        winner: p.winner && { name: p.winner.name, photoUrl: p.winner.photoUrl, percentage: p.winner.percentage },
      })),
    };
  }

  /* ───────────────────────── Envois ───────────────────────── */

  private async brand(associationId: string) {
    const a = await this.prisma.association.findUnique({
      where: { id: associationId },
      select: { name: true, domainName: true },
    });
    const domain = (a?.domainName ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const baseUrl = domain ? `https://${domain}` : (process.env.FRONTEND_URL ?? '').split(',')[0].trim().replace(/\/+$/, '');
    return { appName: a?.name ?? 'Association', baseUrl };
  }

  /** Une personne : notification + push, et e-mail si elle en a un. */
  private async tell(
    associationId: string,
    member: { id: string; email: string | null },
    content: { title: string; message: string; mail: Omit<ElectionMail, 'to'> },
  ) {
    await this.notifications
      .createForUserWithPush({
        associationId,
        userId: member.id,
        type: NotificationType.SYSTEM_ALERT,
        title: content.title,
        message: content.message,
        metadata: { url: '/member/elections' },
        pushTitle: content.title,
        pushBody: content.message,
      })
      .catch((e) => this.logger.warn(`Notification non envoyée : ${(e as Error).message}`));
    if (member.email) void this.mailer.send({ to: member.email, ...content.mail });
  }

  private async notifyMembers(associationId: string, n: { title: string; message: string; url: string }) {
    if (process.env.ELECTIONS_NOTIFICATIONS_ENABLED === 'false') return;
    const members = await this.prisma.user.findMany({
      where: { associationId, role: { in: [UserRole.MEMBER, UserRole.ANTENNA_ADMIN] }, status: UserStatus.ACTIVE, deletedAt: null },
      select: { id: true },
    });
    for (let i = 0; i < members.length; i += BATCH) {
      await Promise.allSettled(
        members.slice(i, i + BATCH).map((m) =>
          this.notifications.createForUserWithPush({
            associationId,
            userId: m.id,
            type: NotificationType.SYSTEM_ALERT,
            title: n.title,
            message: n.message,
            metadata: { url: n.url },
            pushTitle: n.title,
            pushBody: n.message,
          }),
        ),
      );
    }
  }

  private async notifySuperAdmins(member: AuthUser, position: string, election: string) {
    const [me, admins] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: member.id }, select: { firstName: true, lastName: true } }),
      this.prisma.user.findMany({
        where: { associationId: member.associationId, role: UserRole.SUPER_ADMIN, status: UserStatus.ACTIVE, deletedAt: null },
        select: { id: true },
      }),
    ]);
    const message = `${me?.firstName ?? ''} ${me?.lastName ?? ''} candidate au poste « ${position} » (${election}).`;
    await Promise.allSettled(
      admins.map((a) =>
        this.notifications.createForUserWithPush({
          associationId: member.associationId,
          userId: a.id,
          type: NotificationType.SYSTEM_ALERT,
          title: '🙋 Candidature à valider',
          message,
          metadata: { url: '/super-admin/elections' },
          pushTitle: '🙋 Candidature à valider',
          pushBody: message,
        }),
      ),
    );
  }

  private async audit(user: AuthUser, electionId: string, details: Record<string, string>) {
    await this.prisma.auditLog
      .create({
        data: { action: AuditAction.UPDATE, entity: 'Election', entityId: electionId, details, actorUserId: user.id, associationId: user.associationId },
      })
      .catch((e) => this.logger.warn(`Audit non enregistré : ${(e as Error).message}`));
  }
}

function frDate(d: Date): string {
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Paris' });
}
