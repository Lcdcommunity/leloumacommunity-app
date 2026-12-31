// backend/src/modules/elections/election-eligibility.service.ts
// v+ — 🆕 Rattrapage facultatif des mois d'avant l'inscription (`coversPriorMonths`, cf. contribution-lateness.util.ts).
//
// v1.2 — countElectorate(…, asOf) : nombre d'inscrits À UNE DATE (comptes créés avant elle, retard calculé à
//   cette date), pour figer l'électorat d'un scrutin clos.
//
// v1.1 — 🔥 CORRIGÉ (retard de cotisation) : le calcul du retard vit désormais dans UN seul fichier
//   (common/utils/contribution-lateness.util.ts) et part du MOIS DE CRÉATION du compte (avant : `approvedAt || createdAt`,
//   donc un résultat différent de l'écran du membre). Un versement rattaché à un mois antérieur à la création est
//   compté à partir de ce mois. `buildCoveredMonths` / `computeLateMonths` restent exportés ici (ré-export) : les
//   imports existants continuent de fonctionner.
//
// v1.0 — 🆕 NOUVEAU (audit du scrutin) : condition d'électeur « à jour de cotisation », configurable PAR SCRUTIN
//   (colonne `Election.maxLateMonths` : null = aucune condition = comportement historique ; 0 = aucun mois de
//   retard toléré ; 3 = jusqu'à 3 mois de retard…). Réutilise le même calcul de retard que les écrans
//   « Retardataires » (couverture des mois par les cotisations VALIDÉES REGULAR_QUOTA / LATE_QUOTA, prix
//   mensuel de la devise de l'antenne) — pattern volontairement dupliqué comme ailleurs dans le projet.
//
//   • assertCanVote()  : un membre trop en retard reçoit un refus explicite (403) avec le nombre de mois.
//   • canVote()        : même test, sans lever d'erreur (l'écran membre affiche le motif AVANT le clic).
//   • countElectorate(): nombre d'inscrits pour le taux de participation (membres ACTIFS ; si une condition
//                        de retard existe, uniquement les membres qui la respectent). Cache 60 s par couple
//                        (association, seuil) : le calcul global ne tourne pas à chaque rafraîchissement.
//
import { ForbiddenException, Injectable } from '@nestjs/common';
import { ContributionPurpose, ContributionStatus, UserRole, UserStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  buildCoveredMonths,
  computeLateMonths,
  lateMonthsOf,
  type QuotaContribution,
} from '../../common/utils/contribution-lateness.util';

const ELECTORATE_CACHE_TTL_MS = 60_000;
const ELECTORATE_CACHE_MAX = 200;

// Ré-exports : l'implémentation unique est dans common/utils/contribution-lateness.util.ts.
export { buildCoveredMonths, computeLateMonths };
export type { QuotaContribution };

const QUOTA_PURPOSES = [ContributionPurpose.REGULAR_QUOTA, ContributionPurpose.LATE_QUOTA];

@Injectable()
export class ElectionEligibilityService {
  private readonly electorateCache = new Map<string, { value: number; expiresAt: number }>();

  constructor(private readonly prisma: PrismaService) {}

  private async pricingMap(associationId: string): Promise<Record<string, number>> {
    const rows = await this.prisma.pricing.findMany({ where: { associationId } });
    const map: Record<string, number> = {};
    for (const p of rows) map[p.currency] = Number(p.monthlyQuota);
    return map;
  }

  /** Retard (en mois) d'un membre, ou 0 s'il est introuvable. */
  async lateMonthsForUser(associationId: string, userId: string): Promise<number> {
    const [user, pricing] = await Promise.all([
      this.prisma.user.findFirst({
        where: { id: userId, associationId },
        select: {
          createdAt: true,
          contributions: {
            where: { status: ContributionStatus.VALIDATED, purpose: { in: QUOTA_PURPOSES } },
            select: { monthReference: true, yearReference: true, coversPriorMonths: true, validatedAt: true, createdAt: true, amount: true },
          },
          memberships: {
            orderBy: { isPrimary: 'desc' },
            take: 1,
            select: { antenna: { select: { defaultCurrency: true } } },
          },
        },
      }),
      this.pricingMap(associationId),
    ]);
    if (!user) return 0;

    const currency = user.memberships[0]?.antenna?.defaultCurrency ?? 'EUR';
    const monthlyPrice = pricing[currency] || pricing['EUR'] || 0;
    return lateMonthsOf(user.contributions, monthlyPrice, user.createdAt);
  }

  /** Test sans exception : `{ ok, lateMonths, max }`. `max === null` ⇒ aucune condition. */
  async canVote(
    associationId: string,
    userId: string,
    maxLateMonths: number | null | undefined,
  ): Promise<{ ok: boolean; lateMonths: number; max: number | null }> {
    if (maxLateMonths === null || maxLateMonths === undefined) return { ok: true, lateMonths: 0, max: null };
    const lateMonths = await this.lateMonthsForUser(associationId, userId);
    return { ok: lateMonths <= maxLateMonths, lateMonths, max: maxLateMonths };
  }

  async assertCanVote(associationId: string, userId: string, maxLateMonths: number | null | undefined) {
    const r = await this.canVote(associationId, userId, maxLateMonths);
    if (!r.ok) throw new ForbiddenException(ElectionEligibilityService.reason(r.lateMonths, r.max as number));
  }

  static reason(lateMonths: number, max: number): string {
    return max === 0
      ? `Vous devez être à jour de vos cotisations pour voter (retard constaté : ${lateMonths} mois).`
      : `Votre retard de cotisation (${lateMonths} mois) dépasse le maximum toléré pour ce scrutin (${max} mois).`;
  }

  /** Nombre d'inscrits (électeurs potentiels) pour le taux de participation. */
  async countElectorate(associationId: string, maxLateMonths: number | null | undefined, asOf?: Date): Promise<number> {
    const key = `${associationId}|${maxLateMonths ?? 'none'}`;
    const now = Date.now();
    const hit = asOf ? undefined : this.electorateCache.get(key);
    if (hit && hit.expiresAt > now) return hit.value;

    const base = {
      associationId,
      role: UserRole.MEMBER,
      status: UserStatus.ACTIVE,
      deletedAt: null,
      ...(asOf ? { createdAt: { lte: asOf } } : {}),
    };
    let value: number;

    if (maxLateMonths === null || maxLateMonths === undefined) {
      value = await this.prisma.user.count({ where: base });
    } else {
      const [users, pricing] = await Promise.all([
        this.prisma.user.findMany({
          where: base,
          select: {
            createdAt: true,
            contributions: {
              where: { status: ContributionStatus.VALIDATED, purpose: { in: QUOTA_PURPOSES } },
              select: { monthReference: true, yearReference: true, coversPriorMonths: true, validatedAt: true, createdAt: true, amount: true },
            },
            memberships: {
              orderBy: { isPrimary: 'desc' },
              take: 1,
              select: { antenna: { select: { defaultCurrency: true } } },
            },
          },
        }),
        this.pricingMap(associationId),
      ]);
      value = users.filter((u) => {
        const currency = u.memberships[0]?.antenna?.defaultCurrency ?? 'EUR';
        const price = pricing[currency] || pricing['EUR'] || 0;
        return lateMonthsOf(u.contributions, price, u.createdAt, asOf) <= maxLateMonths;
      }).length;
    }

    if (asOf) return value;
    if (this.electorateCache.size >= ELECTORATE_CACHE_MAX) this.electorateCache.clear();
    this.electorateCache.set(key, { value, expiresAt: now + ELECTORATE_CACHE_TTL_MS });
    return value;
  }
}
