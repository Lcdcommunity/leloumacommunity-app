//backend/src/modules/elections/elections.service.ts
//
// v2.0 — 🔥 VOTE ANONYME, VOTE BLANC, RÉSULTATS ENRICHIS (audit du scrutin).
//   • ANONYMAT RÉEL : avant, `ElectionVote` stockait le votant ET son choix dans la même ligne (alors que
//     l'écran promettait « définitif et anonyme »). Un vote écrit maintenant DEUX lignes dans une même
//     transaction : `ElectionParticipation` (émargement : « a voté à ce poste », sans le choix — c'est lui qui
//     empêche le double vote) et `ElectionBallot` (le choix, SANS votant, identifiant aléatoire non ordonné,
//     sans date). Aucune jointure ne relie plus un votant à son bulletin. Les anciens votes (`ElectionVote`)
//     restent lus et additionnés aux résultats ; le double vote est refusé aussi contre eux.
//   • VOTE BLANC : `candidateId` vide + `blank: true` (si `Election.blankVoteEnabled`). Compté à part.
//   • CONDITION D'ÉLECTEUR : `Election.maxLateMonths` (null = aucune) via ElectionEligibilityService ; l'écran
//     membre reçoit `canVote` / `ineligibleReason` pour l'expliquer avant le clic.
//   • RÉSULTATS EN DIRECT enrichis (jamais le moindre votant) : bulletins, suffrages exprimés, blancs,
//     taux de participation par poste (votants / inscrits), classement avec rang, candidat en tête (`isLeader`),
//     égalité (`tie`), quorum atteint ou non. Cache 3 s par scrutin : plusieurs centaines de membres qui
//     rafraîchissent toutes les 5 s ne multiplient plus les requêtes (4 agrégations SQL au lieu de N comptages).
//   • Vote écrit dans une transaction qui re-vérifie que le scrutin est toujours OPEN (plus de vote déposé
//     pendant une clôture).
//
// v1.2 — 🔥 CORRIGÉ (audit du scrutin) : `votedPositionIds`, photos candidats, clôture automatique à `endsAt`,
//   brouillon illisible par un membre, visibilité réglable des résultats (défaut LIVE), SYSTEM_ADMIN exclu du
//   vote, `listClosedElections()`.
//
// v1.1 — 🔥 CORRIGÉ (intégrité du scrutin) : le candidat doit appartenir au poste voté ; e-mail / sous-préfecture
//   des candidats réservés aux administrateurs.
//
// v2.1 — 🔥 CORRIGÉ : (1) participation / quorum d'un scrutin CLOS figés (electorateFor) ; (2) scrutin ouvert
//   mais pas encore commencé : `opensAt` + canVote=false (avant : bouton « Voter » puis refus).
//
// v2.2 — 🔥 RÉSULTATS MASQUÉS JUSQU'À L'ANNONCE (nouveau défaut) : ni pendant le vote ni après la clôture tant
//   que le super admin n'a pas annoncé. Lui seul les voit avant. Les scrutins terminés avant cette version
//   restent consultables.
//
import { Injectable, BadRequestException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ElectionStatus, UserRole } from '@prisma/client';
import { closeExpiredElections, getResultsVisibility, resultsHiddenFor, resultsViewer } from './elections-policy';
import { ElectionEligibilityService } from './election-eligibility.service';

const RESULTS_CACHE_TTL_MS = 3_000;
const RESULTS_CACHE_MAX = 300;

export interface CandidateResult {
  candidateId: string;
  name: string;
  email?: string | null;
  originSubPrefecture?: string | null;
  photoUrl: string | null;
  votes: number;
  /** % des suffrages EXPRIMÉS (hors blancs). */
  percentage: number;
  rank: number;
  isLeader: boolean;
}

export interface PositionResultDto {
  id: string;
  title: string;
  electionStatus: ElectionStatus;
  /** Bulletins déposés (exprimés + blancs). */
  totalVotes: number;
  validVotes: number;
  blankVotes: number;
  blankVoteEnabled: boolean;
  participation: { voted: number; electorate: number; percentage: number };
  quorum: { requiredPercent: number | null; reached: boolean | null };
  leaderCandidateId: string | null;
  tie: boolean;
  results: CandidateResult[];
}

const START_MARGIN_MS = 5 * 60 * 1000;

@Injectable()
export class ElectionsService {
  private readonly resultsCache = new Map<string, { value: PositionResultDto[]; expiresAt: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibility: ElectionEligibilityService,
  ) {}

  // ─── Lecture : élection active ──────────────────────────────────────────────

  /**
   * Élection active pour les membres (statut OPEN) + postes déjà votés + droit de vote de l'appelant.
   * Ne dit JAMAIS pour qui l'appelant a voté (et ne le sait plus : le bulletin est anonyme).
   */
  async getActiveElection(associationId: string, userId?: string) {
    await closeExpiredElections(this.prisma, associationId);

    const election = await this.prisma.election.findFirst({
      where: { associationId, status: ElectionStatus.OPEN },
      orderBy: { createdAt: 'desc' },
      include: {
        positions: {
          orderBy: { order: 'asc' },
          include: {
            candidates: {
              include: {
                user: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    professionalStatus: true,
                    city: true,
                    country: true,
                    profilePhoto: { select: { url: true } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!election) return null;

    let votedPositionIds: string[] = [];
    let canVote = true;
    let ineligibleReason: string | null = null;

    if (userId) {
      const [parts, legacy, elig] = await Promise.all([
        this.prisma.electionParticipation.findMany({
          where: { voterUserId: userId, electionId: election.id },
          select: { positionId: true },
        }),
        this.prisma.electionVote.findMany({
          where: { voterUserId: userId, position: { electionId: election.id } },
          select: { positionId: true },
        }),
        this.eligibility.canVote(associationId, userId, election.maxLateMonths),
      ]);
      votedPositionIds = Array.from(new Set([...parts, ...legacy].map((v) => v.positionId)));
      canVote = elig.ok;
      if (!elig.ok) ineligibleReason = ElectionEligibilityService.reason(elig.lateMonths, elig.max as number);
    }

    // Scrutin ouvert mais pas encore commencé : on le dit AVANT le clic (même marge que castVote).
    const opensAt =
      election.startsAt && Date.now() + START_MARGIN_MS < election.startsAt.getTime()
        ? election.startsAt.toISOString()
        : null;
    if (opensAt) {
      canVote = false;
      ineligibleReason = "Le vote n'a pas encore commencé.";
    }

    // Le bouton « résultats en direct » n'est proposé que si le membre peut vraiment les voir.
    const resultsMode = await getResultsVisibility(this.prisma, associationId);
    const resultsHidden = resultsHiddenFor(election, resultsMode, 'MEMBER');

    return {
      ...election,
      resultsHidden,
      resultsMode,
      opensAt,
      votedPositionIds,
      canVote,
      ineligibleReason,
      positions: election.positions.map((p) => ({
        ...p,
        candidates: p.candidates.map((c) => ({
          ...c,
          user: { ...c.user, profilePhotoUrl: c.user.profilePhoto?.url ?? null },
        })),
      })),
    };
  }

  /** Scrutins clôturés récents : le résultat final reste consultable par les membres. */
  async listClosedElections(associationId: string, limit = 5, role?: UserRole) {
    await closeExpiredElections(this.prisma, associationId);
    const [elections, mode] = await Promise.all([
      this.prisma.election.findMany({
      where: { associationId, status: ElectionStatus.CLOSED },
      orderBy: [{ endsAt: 'desc' }, { updatedAt: 'desc' }],
      take: Math.min(Math.max(limit, 1), 20),
      select: { id: true, title: true, description: true, startsAt: true, endsAt: true, status: true, resultsAnnouncedAt: true, announcementRequired: true },
    }),
      getResultsVisibility(this.prisma, associationId),
    ]);
    return elections.map(({ announcementRequired, ...e }) => ({
      ...e,
      resultsHidden: resultsHiddenFor({ ...e, announcementRequired }, mode, resultsViewer(role)),
    }));
  }

  // ─── Vote ───────────────────────────────────────────────────────────────────

  /**
   * Enregistre un vote anonyme. `candidateId = null` ⇒ vote blanc.
   * Écrit, dans UNE transaction : l'émargement (qui a voté à ce poste) et le bulletin (le choix, sans votant).
   */
  async castVote(
    voterId: string,
    associationId: string,
    positionId: string,
    candidateId: string | null,
    userRole: UserRole,
  ) {
    // 1. Devoir de réserve pour les administrateurs
    if (
      userRole === UserRole.SUPER_ADMIN ||
      userRole === UserRole.ANTENNA_ADMIN ||
      userRole === UserRole.SYSTEM_ADMIN
    ) {
      throw new ForbiddenException(
        "En tant qu'administrateur, vous n'êtes pas autorisé à participer au vote (devoir de réserve).",
      );
    }

    const position = await this.prisma.electionPosition.findUnique({
      where: { id: positionId },
      include: { election: true },
    });

    if (!position || position.election.associationId !== associationId) {
      throw new NotFoundException('Poste électoral introuvable.');
    }
    const election = position.election;

    // 2. Statut et calendrier
    if (election.status !== ElectionStatus.OPEN) {
      throw new BadRequestException('Les votes pour cette élection sont clôturés ou pas encore ouverts.');
    }

    // Marge de 5 minutes avant le début (dérive d'horloge serveur / client).
    const now = new Date();
    if (election.startsAt && now.getTime() + START_MARGIN_MS < election.startsAt.getTime()) {
      throw new BadRequestException("Le scrutin n'a pas encore démarré selon le calendrier.");
    }
    if (election.endsAt && now > election.endsAt) {
      throw new BadRequestException('Le temps imparti pour ce scrutin est écoulé.');
    }

    // 3. Condition d'électeur (à jour de cotisation, si le scrutin l'exige)
    await this.eligibility.assertCanVote(associationId, voterId, election.maxLateMonths);

    // 4. Choix : candidat de CE poste, ou vote blanc autorisé
    if (candidateId === null) {
      if (!election.blankVoteEnabled) {
        throw new BadRequestException("Le vote blanc n'est pas autorisé pour ce scrutin.");
      }
    } else {
      const candidate = await this.prisma.electionCandidate.findFirst({
        where: { id: candidateId, positionId },
        select: { id: true },
      });
      if (!candidate) throw new BadRequestException('Ce candidat ne se présente pas à ce poste.');
    }

    // 5. Double vote contre les ANCIENS votes (modèle non anonyme) — le nouveau est gardé par l'unique de l'émargement
    const legacy = await this.prisma.electionVote.findUnique({
      where: { positionId_voterUserId: { positionId, voterUserId: voterId } },
      select: { id: true },
    });
    if (legacy) throw new ForbiddenException('Vous avez déjà exprimé votre vote pour ce poste.');

    // 6. Émargement + bulletin dans la même transaction, scrutin toujours ouvert
    try {
      const participation = await this.prisma.$transaction(async (tx) => {
        const stillOpen = await tx.election.findFirst({
          where: { id: election.id, status: ElectionStatus.OPEN },
          select: { id: true },
        });
        if (!stillOpen) throw new BadRequestException('Les votes pour cette élection viennent de se clôturer.');

        const p = await tx.electionParticipation.create({
          data: { electionId: election.id, positionId, voterUserId: voterId },
          select: { id: true },
        });
        // Bulletin : AUCUN lien avec le votant (ni identifiant, ni date ; id aléatoire).
        await tx.electionBallot.create({
          data: { electionId: election.id, positionId, candidateId },
          select: { id: true },
        });
        return p;
      });

      this.invalidateResults(election.id);
      return { ok: true, id: participation.id, positionId, blank: candidateId === null };
    } catch (error: unknown) {
      if (typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002') {
        throw new ForbiddenException('Vous avez déjà exprimé votre vote pour ce poste.');
      }
      throw error;
    }
  }

  // ─── Électorat ──────────────────────────────────────────────────────────────

  /**
   * Nombre d'inscrits : en direct tant que le scrutin n'est pas clos, puis FIGÉ. Sans cela, chaque nouvelle
   * inscription faisait baisser la participation d'un scrutin terminé (un quorum atteint ne l'était plus).
   * La date de référence est celle de la clôture (fin prévue, ou clôture manuelle anticipée).
   */
  async electorateFor(election: {
    id: string;
    associationId: string;
    status: ElectionStatus;
    maxLateMonths: number | null;
    endsAt: Date | null;
    updatedAt: Date;
    electorateSnapshot: number | null;
  }): Promise<number> {
    const closed = election.status === ElectionStatus.CLOSED || election.status === ElectionStatus.ARCHIVED;
    if (!closed) return this.eligibility.countElectorate(election.associationId, election.maxLateMonths);
    if (election.electorateSnapshot !== null) return election.electorateSnapshot;

    const asOf = election.endsAt && election.endsAt < election.updatedAt ? election.endsAt : election.updatedAt;
    const value = await this.eligibility.countElectorate(election.associationId, election.maxLateMonths, asOf);
    await this.prisma.election.updateMany({
      where: { id: election.id, electorateSnapshot: null },
      data: { electorateSnapshot: value },
    });
    return value;
  }

  // ─── Résultats en direct ────────────────────────────────────────────────────

  private invalidateResults(electionId: string) {
    for (const key of this.resultsCache.keys()) {
      if (key.startsWith(`${electionId}|`)) this.resultsCache.delete(key);
    }
  }

  /**
   * Résultats en temps réel : bulletins, blancs, participation, classement, candidat en tête, quorum.
   * Aucune donnée de votant n'est jamais renvoyée (elles n'existent plus à côté du choix).
   */
  async getLiveResults(electionId: string, associationId: string, role?: UserRole): Promise<PositionResultDto[]> {
    const isAdminViewer =
      role === UserRole.SUPER_ADMIN || role === UserRole.ANTENNA_ADMIN || role === UserRole.SYSTEM_ADMIN;

    await closeExpiredElections(this.prisma, associationId);

    const election = await this.prisma.election.findFirst({
      where: { id: electionId, associationId },
    });
    if (!election) throw new NotFoundException('Élection introuvable.');

    // Un membre ne lit jamais un brouillon. Ensuite, selon le réglage (défaut : masqués jusqu'à l'annonce).
    if (!isAdminViewer && election.status === ElectionStatus.DRAFT) {
      throw new NotFoundException('Élection introuvable.');
    }
    const viewer = resultsViewer(role);
    if (viewer !== 'BUREAU') {
      const mode = await getResultsVisibility(this.prisma, associationId);
      if (resultsHiddenFor(election, mode, viewer)) {
        throw new ForbiddenException(
          mode === 'AFTER_ANNOUNCE'
            ? 'Les résultats seront dévoilés lors de l’annonce officielle.'
            : 'Les résultats seront publiés à la clôture du scrutin.',
        );
      }
    }

    const cacheKey = `${electionId}|${isAdminViewer ? 1 : 0}|${election.status}`;
    const hit = this.resultsCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) return hit.value;

    const [positions, ballotGroups, legacyGroups, partGroups, electorate] = await Promise.all([
      this.prisma.electionPosition.findMany({
        where: { electionId },
        orderBy: { order: 'asc' },
        include: {
          candidates: {
            include: {
              user: {
                select: {
                  firstName: true,
                  lastName: true,
                  email: true,
                  originSubPrefecture: true,
                  profilePhoto: { select: { url: true } },
                },
              },
            },
          },
        },
      }),
      this.prisma.electionBallot.groupBy({
        by: ['positionId', 'candidateId'],
        where: { electionId },
        _count: { _all: true },
      }),
      this.prisma.electionVote.groupBy({
        by: ['positionId', 'candidateId'],
        where: { position: { electionId } },
        _count: { _all: true },
      }),
      this.prisma.electionParticipation.groupBy({
        by: ['positionId'],
        where: { electionId },
        _count: { _all: true },
      }),
      this.electorateFor(election),
    ]);

    // votes[positionId][candidateId | '__blank__']
    const BLANK = '__blank__';
    const tally = new Map<string, Map<string, number>>();
    const add = (positionId: string, candidateId: string | null, n: number) => {
      const m = tally.get(positionId) ?? new Map<string, number>();
      const k = candidateId ?? BLANK;
      m.set(k, (m.get(k) ?? 0) + n);
      tally.set(positionId, m);
    };
    for (const g of ballotGroups) add(g.positionId, g.candidateId, g._count._all);
    for (const g of legacyGroups) add(g.positionId, g.candidateId, g._count._all);

    const participants = new Map<string, number>();
    for (const g of partGroups) participants.set(g.positionId, (participants.get(g.positionId) ?? 0) + g._count._all);
    for (const g of legacyGroups) participants.set(g.positionId, (participants.get(g.positionId) ?? 0) + g._count._all);

    const out: PositionResultDto[] = positions.map((p) => {
      const t = tally.get(p.id) ?? new Map<string, number>();
      const blankVotes = t.get(BLANK) ?? 0;

      const rows = p.candidates.map((c) => ({
        candidateId: c.id,
        name: `${c.user.firstName} ${c.user.lastName}`,
        email: c.user.email,
        originSubPrefecture: c.user.originSubPrefecture,
        photoUrl: c.user.profilePhoto?.url ?? null,
        votes: t.get(c.id) ?? 0,
      }));
      const validVotes = rows.reduce((s, r) => s + r.votes, 0);
      const totalVotes = validVotes + blankVotes;

      rows.sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name, 'fr'));
      const top = rows.length > 0 ? rows[0].votes : 0;
      const leaders = top > 0 ? rows.filter((r) => r.votes === top) : [];

      let rank = 0;
      let prev = -1;
      const results: CandidateResult[] = rows.map((r, i) => {
        if (r.votes !== prev) {
          rank = i + 1;
          prev = r.votes;
        }
        return {
          candidateId: r.candidateId,
          name: r.name,
          ...(isAdminViewer ? { email: r.email, originSubPrefecture: r.originSubPrefecture } : {}),
          photoUrl: r.photoUrl,
          votes: r.votes,
          percentage: validVotes > 0 ? (r.votes / validVotes) * 100 : 0,
          rank,
          isLeader: top > 0 && r.votes === top,
        };
      });

      const voted = participants.get(p.id) ?? 0;
      const percentage = electorate > 0 ? Math.min(100, (voted / electorate) * 100) : 0;
      const required = election.quorumPercent ?? null;

      return {
        id: p.id,
        title: p.title,
        electionStatus: election.status,
        totalVotes,
        validVotes,
        blankVotes,
        blankVoteEnabled: election.blankVoteEnabled,
        participation: { voted, electorate, percentage },
        quorum: { requiredPercent: required, reached: required === null ? null : percentage >= required },
        leaderCandidateId: leaders.length === 1 ? leaders[0].candidateId : null,
        tie: leaders.length > 1,
        results,
      };
    });

    if (this.resultsCache.size >= RESULTS_CACHE_MAX) this.resultsCache.clear();
    this.resultsCache.set(cacheKey, { value: out, expiresAt: Date.now() + RESULTS_CACHE_TTL_MS });
    return out;
  }
}
