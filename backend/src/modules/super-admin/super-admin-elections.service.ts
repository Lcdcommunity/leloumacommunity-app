/////// backend/src/modules/super-admin/super-admin-elections.service.ts
//
// v1.4 — 🆕 candidatures des membres : un scrutin ne s'ouvre pas tant qu'elles sont ouvertes ou en attente de
//   décision ; retirer un candidat marque sa candidature comme refusée.
//
// v1.3 — 🔥 CORRIGÉ : électorat figé à la clôture ; un scrutin programmé est annoncé avec sa date de début.
//
// v1.2 — 🔥 VOTE ANONYME / RÈGLES : les comptages « ce scrutin / poste / candidat contient-il des votes ? »
//   incluent maintenant les bulletins anonymes (`ElectionBallot`) en plus des anciens votes (`ElectionVote`) ;
//   règles par scrutin (vote blanc, quorum, retard de cotisation toléré) à la création et via updateRules()
//   (brouillon uniquement).
//
// v1.1 — 🔥 CORRIGÉ (audit du scrutin) — intégrité des votes et cohérence du cycle de vie :
//   • updateStatus() acceptait n'importe quel passage de statut. Avec OPEN → DRAFT, un scrutin en cours
//     redevenait modifiable, et supprimer ensuite un candidat / un poste effaçait en CASCADE les votes déjà
//     exprimés ; CLOSED → OPEN rouvrait un scrutin dont les résultats étaient connus. Désormais :
//     DRAFT → OPEN | ARCHIVED, OPEN → CLOSED, CLOSED → ARCHIVED (elections-policy.ts), transition réservée
//     de façon ATOMIQUE (`updateMany` conditionné au statut courant, 409 sinon).
//   • Ouverture : au moins un poste, au moins un candidat par poste, pas de date de fin déjà dépassée, et
//     un seul scrutin ouvert à la fois par association (l'écran membre n'en affiche qu'un).
//   • deleteElection() effaçait tout, votes compris, même ouvert ou clôturé. Refusé tant que le scrutin est
//     ouvert ou contient des votes (409) : on l'ARCHIVE à la place.
//   • addCandidate() ne vérifiait pas que le membre appartient à l'association (référence reçue du client) :
//     un identifiant d'une autre association était accepté et exposé aux membres. Le candidat doit être un
//     compte ACTIF, non supprimé, de l'association.
//   • updatePosition / deletePosition / removeCandidate : refus (409) si des votes existent déjà (jamais de
//     suppression en cascade de suffrages).
//   • createElection() : dates validées (fin postérieure au début), titre non vide.
//   • Journal d'audit (CREATE / UPDATE / DELETE, entité « Election ») sur création, changement de statut et
//     suppression ; clôture automatique des scrutins expirés avant toute lecture.
//   • Ouverture d'un scrutin : notification in-app + push à tous les membres actifs (l'écran membre promettait
//     « Vous serez notifié dès l'ouverture » sans qu'aucune notification ne parte). Envoi en arrière-plan,
//     par lots, sans bloquer la réponse ; coupe-circuit ELECTIONS_NOTIFICATIONS_ENABLED=false.
//
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { AuditAction, ElectionStatus, NotificationType, UserRole, UserStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  closeExpiredElections,
  isTransitionAllowed,
  statusLabel,
  validateElectionDates,
  validateElectionRules,
} from '../elections/elections-policy';
import { ElectionsService } from '../elections/elections.service';

const NOTIFY_BATCH = 10;

@Injectable()
export class SuperAdminElectionsService {
  private readonly logger = new Logger(SuperAdminElectionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly audit?: AuditService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly elections?: ElectionsService,
  ) {}

  // ─── Utilitaires ────────────────────────────────────────────────────────────

  private async logAudit(
    action: AuditAction,
    associationId: string,
    actorUserId: string | undefined,
    entityId: string,
    details: Record<string, string | number | boolean | null>,
  ) {
    if (!this.audit) return;
    try {
      await this.audit.log({ associationId, actorUserId, action, entity: 'Election', entityId, details });
    } catch (err) {
      this.logger.warn(`Audit élection non enregistré : ${(err as Error)?.message ?? err}`);
    }
  }

  /** Suffrages déjà exprimés (anciens votes + bulletins anonymes). */
  private async votesCountForElection(electionId: string): Promise<number> {
    const [legacy, ballots] = await Promise.all([
      this.prisma.electionVote.count({ where: { position: { electionId } } }),
      this.prisma.electionBallot.count({ where: { electionId } }),
    ]);
    return legacy + ballots;
  }

  private async votesCountForPosition(positionId: string): Promise<number> {
    const [legacy, ballots] = await Promise.all([
      this.prisma.electionVote.count({ where: { positionId } }),
      this.prisma.electionBallot.count({ where: { positionId } }),
    ]);
    return legacy + ballots;
  }

  private async votesCountForCandidate(candidateId: string): Promise<number> {
    const [legacy, ballots] = await Promise.all([
      this.prisma.electionVote.count({ where: { candidateId } }),
      this.prisma.electionBallot.count({ where: { candidateId } }),
    ]);
    return legacy + ballots;
  }

  // ─── Lecture ────────────────────────────────────────────────────────────────

  async listElections(associationId: string) {
    await closeExpiredElections(this.prisma, associationId);
    return this.prisma.election.findMany({
      where: { associationId },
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
                    email: true,
                    professionalStatus: true,
                    profilePhoto: { select: { url: true } }
                  }
                }
              }
            }
          }
        },
        _count: { select: { positions: true } }
      }
    });
  }

  // ─── Scrutin ────────────────────────────────────────────────────────────────

  async createElection(
    associationId: string,
    title: string,
    description?: string,
    startsAt?: string,
    endsAt?: string,
    actorUserId?: string,
    rules?: { blankVoteEnabled?: boolean; quorumPercent?: number | null; maxLateMonths?: number | null },
  ) {
    const cleanTitle = (title ?? '').trim();
    if (!cleanTitle) throw new BadRequestException('Le titre est requis.');

    const starts = startsAt ? new Date(startsAt) : null;
    const ends = endsAt ? new Date(endsAt) : null;
    const dateError = validateElectionDates(starts, ends);
    if (dateError) throw new BadRequestException(dateError);
    const rulesError = validateElectionRules(rules ?? {});
    if (rulesError) throw new BadRequestException(rulesError);

    const created = await this.prisma.election.create({
      data: {
        associationId,
        title: cleanTitle,
        description,
        startsAt: starts,
        endsAt: ends,
        status: ElectionStatus.DRAFT,
        ...(rules?.blankVoteEnabled !== undefined ? { blankVoteEnabled: rules.blankVoteEnabled } : {}),
        quorumPercent: rules?.quorumPercent ? rules.quorumPercent : null,
        maxLateMonths: rules?.maxLateMonths ?? null,
      }
    });

    await this.logAudit(AuditAction.CREATE, associationId, actorUserId, created.id, { title: cleanTitle });
    return created;
  }

  /** Règles du scrutin (vote blanc, quorum, retard toléré) — modifiables uniquement en brouillon. */
  async updateRules(
    associationId: string,
    electionId: string,
    rules: { blankVoteEnabled?: boolean; quorumPercent?: number | null; maxLateMonths?: number | null },
    actorUserId?: string,
  ) {
    const election = await this.prisma.election.findFirst({ where: { id: electionId, associationId } });
    if (!election) throw new NotFoundException('Élection introuvable.');
    if (election.status !== ElectionStatus.DRAFT) {
      throw new BadRequestException('Les règles ne sont modifiables que tant que le scrutin est en brouillon.');
    }
    const rulesError = validateElectionRules(rules);
    if (rulesError) throw new BadRequestException(rulesError);

    const res = await this.prisma.election.updateMany({
      where: { id: electionId, associationId, status: ElectionStatus.DRAFT },
      data: {
        ...(rules.blankVoteEnabled !== undefined ? { blankVoteEnabled: rules.blankVoteEnabled } : {}),
        ...(rules.quorumPercent !== undefined ? { quorumPercent: rules.quorumPercent ? rules.quorumPercent : null } : {}),
        ...(rules.maxLateMonths !== undefined ? { maxLateMonths: rules.maxLateMonths } : {}),
      },
    });
    if (res.count !== 1) throw new ConflictException('Le statut de ce scrutin vient de changer : rechargez la page.');

    await this.logAudit(AuditAction.UPDATE, associationId, actorUserId, electionId, {
      rules: 'updated',
      blankVoteEnabled: rules.blankVoteEnabled ?? null,
      quorumPercent: rules.quorumPercent ?? null,
      maxLateMonths: rules.maxLateMonths ?? null,
    });
    return this.prisma.election.findFirst({ where: { id: electionId, associationId } });
  }

  async updateStatus(associationId: string, electionId: string, status: ElectionStatus, actorUserId?: string) {
    await closeExpiredElections(this.prisma, associationId);

    const election = await this.prisma.election.findFirst({
      where: { id: electionId, associationId },
      include: {
        positions: { select: { id: true, title: true, _count: { select: { candidates: true } } } },
      },
    });
    if (!election) throw new NotFoundException("Élection introuvable.");

    // Idempotent : un double clic ne doit pas produire d'erreur.
    if (election.status === status) return election;

    if (!isTransitionAllowed(election.status, status)) {
      throw new BadRequestException(
        `Changement de statut impossible : ${statusLabel(election.status)} → ${statusLabel(status)}.`,
      );
    }

    if (status === ElectionStatus.OPEN) {
      if (election.positions.length === 0) {
        throw new BadRequestException('Ajoutez au moins un poste avant d\'ouvrir le scrutin.');
      }
      const empty = election.positions.find((p) => p._count.candidates === 0);
      if (empty) {
        throw new BadRequestException(`Le poste « ${empty.title} » n'a aucun candidat : ajoutez-en avant l'ouverture.`);
      }
      if (election.endsAt && election.endsAt.getTime() <= Date.now()) {
        throw new BadRequestException('La date de fin du scrutin est déjà dépassée : modifiez-la ou créez un nouveau scrutin.');
      }
      if (election.candidaciesOpen && election.candidaciesEndAt && election.candidaciesEndAt.getTime() > Date.now()) {
        throw new BadRequestException('Les candidatures sont encore ouvertes : fermez-les avant de lancer le vote.');
      }
      const pending = await this.prisma.electionCandidacy.count({ where: { electionId, status: 'PENDING' } });
      if (pending > 0) {
        throw new BadRequestException(`${pending} candidature(s) attendent votre décision.`);
      }
      const alreadyOpen = await this.prisma.election.findFirst({
        where: { associationId, status: ElectionStatus.OPEN, id: { not: electionId } },
        select: { title: true },
      });
      if (alreadyOpen) {
        throw new ConflictException(`Un autre scrutin est déjà ouvert (« ${alreadyOpen.title} ») : clôturez-le d'abord.`);
      }
    }

    // Réservation atomique de la transition (jamais d'écrasement d'un changement concurrent).
    const res = await this.prisma.election.updateMany({
      where: { id: electionId, associationId, status: election.status },
      data: { status, candidaciesOpen: false },
    });
    if (res.count !== 1) {
      throw new ConflictException('Le statut de ce scrutin vient de changer : rechargez la page.');
    }

    await this.logAudit(AuditAction.UPDATE, associationId, actorUserId, electionId, {
      from: election.status,
      to: status,
    });

    if (status === ElectionStatus.CLOSED && this.elections) {
      const closed = await this.prisma.election.findFirst({ where: { id: electionId, associationId } });
      if (closed) await this.elections.electorateFor(closed);
    }

    if (status === ElectionStatus.OPEN) {
      void this.notifyElectionOpened(associationId, election.id, election.title, election.startsAt).catch((err) =>
        this.logger.warn(`Notification d'ouverture non envoyée : ${(err as Error)?.message ?? err}`),
      );
    }

    return this.prisma.election.findFirst({ where: { id: electionId, associationId } });
  }

  async deleteElection(associationId: string, electionId: string, actorUserId?: string) {
    const election = await this.prisma.election.findFirst({
      where: { id: electionId, associationId }
    });
    if (!election) throw new NotFoundException("Élection introuvable.");

    if (election.status === ElectionStatus.OPEN) {
      throw new BadRequestException('Un scrutin ouvert ne peut pas être supprimé : clôturez-le d\'abord.');
    }
    const votes = await this.votesCountForElection(electionId);
    if (votes > 0) {
      throw new ConflictException(
        `Ce scrutin contient ${votes} vote(s) : il ne peut pas être supprimé (intégrité du scrutin). Archivez-le à la place.`,
      );
    }

    const deleted = await this.prisma.election.delete({ where: { id: electionId } });
    await this.logAudit(AuditAction.DELETE, associationId, actorUserId, electionId, { title: election.title });
    return deleted;
  }

  // ─── Postes ─────────────────────────────────────────────────────────────────

  async addPosition(associationId: string, electionId: string, title: string, order: number) {
    const election = await this.prisma.election.findFirst({
      where: { id: electionId, associationId }
    });
    if (!election) throw new NotFoundException("Élection introuvable.");
    if (election.status !== ElectionStatus.DRAFT) throw new BadRequestException("Impossible de modifier une élection en cours.");

    const cleanTitle = (title ?? '').trim();
    if (!cleanTitle) throw new BadRequestException('Le titre du poste est requis.');

    return this.prisma.electionPosition.create({
      data: { electionId, title: cleanTitle, order }
    });
  }

  async updatePosition(associationId: string, positionId: string, title: string) {
    const position = await this.prisma.electionPosition.findFirst({
      where: { id: positionId, election: { associationId } },
      include: { election: true }
    });
    if (!position) throw new NotFoundException("Poste introuvable.");
    if (position.election.status !== ElectionStatus.DRAFT) throw new BadRequestException("Impossible de modifier une élection en cours.");

    const cleanTitle = (title ?? '').trim();
    if (!cleanTitle) throw new BadRequestException('Le titre du poste est requis.');

    return this.prisma.electionPosition.update({
      where: { id: positionId },
      data: { title: cleanTitle }
    });
  }

  async deletePosition(associationId: string, positionId: string) {
    const position = await this.prisma.electionPosition.findFirst({
      where: { id: positionId, election: { associationId } },
      include: { election: true }
    });
    if (!position) throw new NotFoundException("Poste introuvable.");
    if (position.election.status !== ElectionStatus.DRAFT) throw new BadRequestException("Impossible de modifier une élection en cours.");

    // La suppression d'un poste efface ses votes en CASCADE : refus s'il en existe.
    const votes = await this.votesCountForPosition(positionId);
    if (votes > 0) {
      throw new ConflictException(`Ce poste contient ${votes} vote(s) : suppression impossible.`);
    }

    return this.prisma.electionPosition.delete({
      where: { id: positionId }
    });
  }

  // ─── Candidats ──────────────────────────────────────────────────────────────

  async addCandidate(associationId: string, positionId: string, userId: string, bio?: string) {
    const position = await this.prisma.electionPosition.findFirst({
      where: { id: positionId, election: { associationId } },
      include: { election: true }
    });

    if (!position) throw new NotFoundException("Poste introuvable.");
    if (position.election.status !== ElectionStatus.DRAFT) throw new BadRequestException("Vous ne pouvez ajouter des candidats que lorsque l'élection est en statut Brouillon.");

    // Référence reçue du client : le candidat doit appartenir à CETTE association et être actif.
    const member = await this.prisma.user.findFirst({
      where: { id: userId, associationId, status: UserStatus.ACTIVE, deletedAt: null },
      select: { id: true },
    });
    if (!member) {
      throw new BadRequestException("Ce membre est introuvable ou n'est pas actif dans votre association.");
    }

    try {
      return await this.prisma.electionCandidate.create({
        data: { positionId, userId, bio }
      });
    } catch (error: unknown) {
      if (typeof error === 'object' && error !== null && 'code' in error && (error as { code: string }).code === 'P2002') {
        throw new BadRequestException("Ce membre est déjà candidat à ce poste.");
      }
      throw error;
    }
  }

  async removeCandidate(associationId: string, candidateId: string) {
    const candidate = await this.prisma.electionCandidate.findFirst({
      where: { id: candidateId, position: { election: { associationId } } },
      include: { position: { include: { election: true } } }
    });
    if (!candidate) throw new NotFoundException("Candidat introuvable.");
    if (candidate.position.election.status !== ElectionStatus.DRAFT) throw new BadRequestException("Impossible de modifier une élection en cours.");

    // Retirer un candidat efface ses votes en CASCADE : refus s'il en a reçu.
    const votes = await this.votesCountForCandidate(candidateId);
    if (votes > 0) {
      throw new ConflictException(`Ce candidat a déjà reçu ${votes} vote(s) : il ne peut plus être retiré.`);
    }

    await this.prisma.electionCandidacy.updateMany({
      where: { electionId: candidate.position.election.id, userId: candidate.userId, status: 'APPROVED' },
      data: { status: 'REJECTED', rejectionReason: 'Retiré de la liste par un administrateur.' },
    });
    return this.prisma.electionCandidate.delete({
      where: { id: candidateId }
    });
  }

  // ─── Notification d'ouverture ───────────────────────────────────────────────

  /** In-app + push à tous les membres actifs, par lots, hors chemin de réponse. */
  private async notifyElectionOpened(associationId: string, electionId: string, title: string, startsAt?: Date | null) {
    if (!this.notifications) return;
    if (process.env.ELECTIONS_NOTIFICATIONS_ENABLED === 'false') return;

    const members = await this.prisma.user.findMany({
      where: { associationId, role: UserRole.MEMBER, status: UserStatus.ACTIVE, deletedAt: null },
      select: { id: true },
    });

    // Scrutin programmé : ne pas annoncer « votez maintenant » avant la date de début.
    const later = startsAt && startsAt.getTime() > Date.now() + 5 * 60 * 1000
      ? startsAt.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })
      : null;

    for (let i = 0; i < members.length; i += NOTIFY_BATCH) {
      const batch = members.slice(i, i + NOTIFY_BATCH);
      await Promise.allSettled(
        batch.map((m) =>
          this.notifications!.createForUserWithPush({
            associationId,
            userId: m.id,
            type: NotificationType.SYSTEM_ALERT,
            title: later ? '🗳️ Scrutin annoncé' : '🗳️ Scrutin ouvert',
            message: later
              ? `Le scrutin « ${title} » est programmé : le vote ouvrira le ${later}.`
              : `Le scrutin « ${title} » est ouvert. Rendez-vous dans l'espace électoral pour voter.`,
            metadata: { url: '/member/elections', electionId },
            pushTitle: later ? '🗳️ Scrutin annoncé' : '🗳️ Scrutin ouvert',
            pushBody: later ? `« ${title} » : vote à partir du ${later}.` : `« ${title} » : votez dès maintenant.`,
          }),
        ),
      );
    }
  }
}
