// backend/src/modules/nav-badges/nav-badges.service.ts
//
// v1.0 — 🆕 NOUVEAU : les menus n'affichaient aucun compteur de travail en attente. Chaque compteur reprend
//   la MÊME règle que la page correspondante (mêmes statuts, même périmètre d'antenne) pour que le badge et
//   la liste annoncent le même chiffre. « action » = à traiter par ce rôle ; « info » = pour information.
//   Lecture seule. Un compteur en erreur est ignoré sans faire tomber les autres.
//
// v1.1 — super admin : badge « Élections » (candidatures à valider, résultats à annoncer).
//
import { Injectable, Logger } from '@nestjs/common';
import {
  ContributionStatus, ElectionStatus, EventStatus, ExpenseStatus, ProjectStatus, ProposalStatus,
  TransferStatus, UserRole, UserStatus, VoteSessionStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { resolveAntennaScope } from '../../common/utils/antenna-scope.util';
import { EventsService } from '../events/events.service';
import { ElectionsService } from '../elections/elections.service';
import { closeExpiredElections } from '../elections/elections-policy';
import { ProjectVotesService } from '../project-votes/project-votes.service';

export type BadgeKey =
  | 'accounts' | 'contributions' | 'expenses' | 'proposals' | 'projects'
  | 'transfers' | 'commissions' | 'events' | 'projectVotes' | 'elections';

export type Badge = { count: number; tone: 'action' | 'info' };
export type NavBadges = { unread: number; items: Partial<Record<BadgeKey, Badge>> };

type Counter = [BadgeKey, Badge['tone'], () => Promise<number>];

@Injectable()
export class NavBadgesService {
  private readonly logger = new Logger(NavBadgesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly elections: ElectionsService,
    private readonly projectVotes: ProjectVotesService,
  ) {}

  async getBadges(user: AuthUser): Promise<NavBadges> {
    const [unread, results] = await Promise.all([
      this.safe('unread', () => this.countUnread(user)),
      Promise.all(
        this.countersFor(user).map(async ([key, tone, run]) => [key, tone, await this.safe(key, run)] as const),
      ),
    ]);

    const items: NavBadges['items'] = {};
    for (const [key, tone, count] of results) {
      if (count > 0) items[key] = { count, tone };
    }
    return { unread, items };
  }

  private async safe(label: string, run: () => Promise<number>): Promise<number> {
    try {
      return await run();
    } catch (error) {
      this.logger.warn(`Compteur « ${label} » indisponible : ${(error as Error).message}`);
      return 0;
    }
  }

  /** Même règle que la page Notifications, qui ne montre que les 200 dernières : pas de badge « fantôme ». */
  private async countUnread(user: AuthUser): Promise<number> {
    const latest = await this.prisma.notificationRecipient.findMany({
      where: {
        userId: user.id,
        notification: user.associationId ? { associationId: user.associationId } : {},
      },
      orderBy: [{ notification: { createdAt: 'desc' } }],
      take: 200,
      select: { readAt: true },
    });
    return latest.filter((r) => !r.readAt).length;
  }

  private countersFor(user: AuthUser): Counter[] {
    if (user.role === UserRole.SYSTEM_ADMIN) {
      return [['commissions', 'action', () =>
        this.prisma.platformTransfer.count({ where: { status: TransferStatus.PENDING_VALIDATION } })]];
    }

    const associationId = user.associationId;
    if (!associationId) return [];

    if (user.role === UserRole.MEMBER) return this.memberCounters(user, associationId);

    const isBureau = user.role === UserRole.SUPER_ADMIN;
    // Admin d'antenne : ses affectations actives ; liste vide = aucun résultat (fermé par défaut).
    const antennaIds = isBureau ? undefined : resolveAntennaScope(user) ?? [];
    const byAntenna = antennaIds ? { antennaId: { in: antennaIds } } : {};

    const counters: Counter[] = [
      ['accounts', 'action', () => this.prisma.user.count({
        where: {
          associationId,
          role: UserRole.MEMBER,
          status: UserStatus.PENDING_APPROVAL,
          ...(antennaIds ? { memberships: { some: { antennaId: { in: antennaIds } } } } : {}),
        },
      })],
      // Le bureau consulte les cotisations, ce sont les antennes qui les valident.
      ['contributions', isBureau ? 'info' : 'action', () => this.prisma.contribution.count({
        where: { associationId, status: ContributionStatus.PENDING_VALIDATION, ...byAntenna },
      })],
      ['proposals', 'action', () => this.prisma.projectProposal.count({
        where: { associationId, status: { in: [ProposalStatus.SUBMITTED, ProposalStatus.UNDER_REVIEW] }, ...byAntenna },
      })],
    ];

    if (isBureau) {
      counters.push(
        // Candidatures à valider + scrutins clos dont les résultats attendent l'annonce.
        ['elections', 'action', async () => {
          await closeExpiredElections(this.prisma, associationId);
          const [pending, toAnnounce] = await Promise.all([
            this.prisma.electionCandidacy.count({
              where: { status: 'PENDING', election: { associationId, status: ElectionStatus.DRAFT } },
            }),
            this.prisma.election.count({
              where: { associationId, status: ElectionStatus.CLOSED, announcementRequired: true, resultsAnnouncedAt: null },
            }),
          ]);
          return pending + toAnnounce;
        }],
        ['expenses', 'action', () => this.prisma.expense.count({
          where: { associationId, status: ExpenseStatus.PENDING_VALIDATION },
        })],
        ['projects', 'action', () => this.prisma.project.count({
          where: { associationId, status: ProjectStatus.UNDER_REVIEW },
        })],
      );
    } else {
      counters.push(['transfers', 'action', () => this.prisma.antennaTransfer.count({
        where: { receiverAntennaId: { in: antennaIds ?? [] }, status: TransferStatus.PENDING_VALIDATION },
      })]);
    }
    return counters;
  }

  private memberCounters(user: AuthUser, associationId: string): Counter[] {
    return [
      ['events', 'action', async () => {
        const now = new Date();
        const upcoming = await this.prisma.event.count({
          where: { associationId, status: EventStatus.PUBLISHED, startsAt: { gte: now } },
        });
        if (upcoming === 0) return 0;
        // Même règle de visibilité et de réponse que le bandeau du tableau de bord membre.
        const res = await this.events.listEvents(user.id, UserRole.MEMBER, associationId, 1, 100, 'PUBLISHED');
        return (res.items as unknown as Array<{ startsAt: Date; attendees: unknown[] }>)
          .filter((e) => e.attendees.length === 0 && new Date(e.startsAt) >= now).length;
      }],
      ['projectVotes', 'action', async () => {
        const open = await this.prisma.voteSession.count({
          where: { associationId, status: VoteSessionStatus.OPEN, projectId: { not: null } },
        });
        if (open === 0) return 0;
        const rows = (await this.projectVotes.listMine(user)) as unknown as Array<{
          status: string; hasVoted: boolean; myEligibility: { ok: boolean } | null;
        }>;
        return rows.filter((r) => r.status === 'OPEN' && !r.hasVoted && r.myEligibility?.ok !== false).length;
      }],
      ['elections', 'action', async () => {
        const open = await this.prisma.election.count({ where: { associationId, status: ElectionStatus.OPEN } });
        if (open === 0) return 0;
        const election = await this.elections.getActiveElection(associationId, user.id);
        if (!election || !election.canVote) return 0;
        const voted = new Set(election.votedPositionIds);
        return election.positions.filter((p) => !voted.has(p.id)).length;
      }],
    ];
  }
}
