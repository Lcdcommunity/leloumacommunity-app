// backend/src/modules/project-votes/project-vote-eligibility.service.ts
// v+ — 🆕 Rattrapage facultatif des mois d'avant l'inscription (`coversPriorMonths`, cf. contribution-lateness.util.ts).
//
// v1.1 — 🔥 CORRIGÉ (retard de cotisation) : le retard part du MOIS DE CRÉATION du compte (avant : `approvedAt || createdAt`)
//   et utilise le calcul unique de common/utils/contribution-lateness.util.ts, comme tous les autres écrans.
//
// v1.0 — 🆕 NOUVEAU (vote des projets) : condition d'électeur « à jour de cotisation » pour le vote des membres sur
//   un projet, configurable PAR VOTE (`VoteSession.maxLateMonths` : null = aucune condition = comportement
//   historique ; 0 = à jour ; n = retard toléré en mois). Même calcul de retard que les scrutins (couverture des
//   mois par les cotisations VALIDÉES REGULAR_QUOTA / LATE_QUOTA, prix mensuel de la devise de l'antenne) :
//   les fonctions pures `buildCoveredMonths` / `computeLateMonths` sont RÉUTILISÉES, rien n'est dupliqué.
//   • eligibleIds()  : électeurs respectant la condition (notifications, taille de l'électorat) ;
//   • countEligible(): leur nombre, mis en cache 60 s par (association, antenne, seuil) ;
//   • canVote()      : test d'un membre précis `{ ok, lateMonths, max }` (refus 403 explicite + motif sur l'écran).
//   Sans condition (null), aucune requête de cotisation n'est faite : coût identique à avant.
//
// v1.2 — countEligibleAt() : électorat à la date de clôture (résultat d'un vote clos figé).
//
import { Injectable } from '@nestjs/common';
import { ContributionPurpose, ContributionStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { lateMonthsOf } from '../../common/utils/contribution-lateness.util';

const CACHE_TTL_MS = 60_000;
const CACHE_MAX = 300;
const QUOTA_PURPOSES = [ContributionPurpose.REGULAR_QUOTA, ContributionPurpose.LATE_QUOTA];

const MEMBER_SELECT = {
  id: true,
  createdAt: true,
  contributions: {
    where: { status: ContributionStatus.VALIDATED, purpose: { in: QUOTA_PURPOSES } },
    select: { monthReference: true, yearReference: true, coversPriorMonths: true, validatedAt: true, createdAt: true, amount: true },
  },
  memberships: {
    orderBy: { isPrimary: 'desc' as const },
    take: 1,
    select: { antenna: { select: { defaultCurrency: true } } },
  },
} satisfies Prisma.UserSelect;

export interface VoteEligibility {
  ok: boolean;
  lateMonths: number;
  max: number | null;
}

export function lateReason(lateMonths: number, max: number): string {
  return max === 0
    ? `Vous devez être à jour de vos cotisations pour voter (retard constaté : ${lateMonths} mois).`
    : `Votre retard de cotisation (${lateMonths} mois) dépasse le maximum toléré pour ce vote (${max} mois).`;
}

@Injectable()
export class ProjectVoteEligibilityService {
  private readonly cache = new Map<string, { value: number; expiresAt: number }>();

  constructor(private readonly prisma: PrismaService) {}

  private async pricingMap(associationId: string): Promise<Record<string, number>> {
    const rows = await this.prisma.pricing.findMany({ where: { associationId } });
    const map: Record<string, number> = {};
    for (const p of rows) map[p.currency] = Number(p.monthlyQuota);
    return map;
  }

  private lateOf(
    u: { createdAt: Date; contributions: Array<{ monthReference: number | null; yearReference: number | null; coversPriorMonths: boolean; validatedAt: Date | null; createdAt: Date; amount: unknown }>; memberships: Array<{ antenna: { defaultCurrency: string } | null }> },
    pricing: Record<string, number>,
    asOf?: Date,
  ): number {
    const currency = u.memberships[0]?.antenna?.defaultCurrency ?? 'EUR';
    const price = pricing[currency] || pricing['EUR'] || 0;
    return lateMonthsOf(u.contributions, price, u.createdAt, asOf);
  }

  /** Identifiants des électeurs (déjà filtrés par `where`) qui respectent la condition de retard. */
  async eligibleIds(associationId: string, where: Prisma.UserWhereInput, maxLateMonths: number | null | undefined, take = 5000, asOf?: Date): Promise<string[]> {
    if (maxLateMonths === null || maxLateMonths === undefined) {
      const rows = await this.prisma.user.findMany({ where, select: { id: true }, take });
      return rows.map((r) => r.id);
    }
    const [users, pricing] = await Promise.all([
      this.prisma.user.findMany({ where, select: MEMBER_SELECT, take }),
      this.pricingMap(associationId),
    ]);
    return users.filter((u) => this.lateOf(u, pricing, asOf) <= maxLateMonths).map((u) => u.id);
  }

  /** Électorat À UNE DATE (comptes créés avant elle), sans cache : sert à figer un vote clos. */
  async countEligibleAt(associationId: string, where: Prisma.UserWhereInput, maxLateMonths: number | null | undefined, asOf: Date): Promise<number> {
    const at: Prisma.UserWhereInput = { ...where, createdAt: { lte: asOf } };
    if (maxLateMonths === null || maxLateMonths === undefined) return this.prisma.user.count({ where: at });
    return (await this.eligibleIds(associationId, at, maxLateMonths, 20000, asOf)).length;
  }

  async countEligible(associationId: string, antennaId: string | null, where: Prisma.UserWhereInput, maxLateMonths: number | null | undefined): Promise<number> {
    if (maxLateMonths === null || maxLateMonths === undefined) return this.prisma.user.count({ where });
    const key = `${associationId}|${antennaId ?? '*'}|${maxLateMonths}`;
    const now = Date.now();
    const hit = this.cache.get(key);
    if (hit && hit.expiresAt > now) return hit.value;
    const value = (await this.eligibleIds(associationId, where, maxLateMonths, 20000)).length;
    if (this.cache.size >= CACHE_MAX) this.cache.clear();
    this.cache.set(key, { value, expiresAt: now + CACHE_TTL_MS });
    return value;
  }

  async canVote(associationId: string, userId: string, maxLateMonths: number | null | undefined): Promise<VoteEligibility> {
    if (maxLateMonths === null || maxLateMonths === undefined) return { ok: true, lateMonths: 0, max: null };
    const [user, pricing] = await Promise.all([
      this.prisma.user.findFirst({ where: { id: userId, associationId }, select: MEMBER_SELECT }),
      this.pricingMap(associationId),
    ]);
    if (!user) return { ok: false, lateMonths: 0, max: maxLateMonths };
    const lateMonths = this.lateOf(user, pricing);
    return { ok: lateMonths <= maxLateMonths, lateMonths, max: maxLateMonths };
  }
}
