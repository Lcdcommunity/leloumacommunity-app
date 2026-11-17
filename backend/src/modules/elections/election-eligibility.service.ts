// backend/src/modules/elections/election-eligibility.service.ts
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

const ELECTORATE_CACHE_TTL_MS = 60_000;
const ELECTORATE_CACHE_MAX = 200;

export interface QuotaContribution {
  monthReference: number | null;
  yearReference: number | null;
  validatedAt: Date | null;
  createdAt: Date;
  amount?: unknown;
}

/** Mois couverts par les cotisations (même logique que member.service / admin.service). */
export function buildCoveredMonths(contributions: QuotaContribution[], monthlyPrice: number): Set<string> {
  const covered = new Set<string>();
  for (const c of contributions) {
    const amt = c.amount != null ? Number(c.amount) : 0;
    const numMonths =
      monthlyPrice > 0 && amt > 0 ? Math.min(48, Math.max(1, Math.floor(amt / monthlyPrice))) : 1;

    let m: number;
    let y: number;
    if (c.monthReference && c.yearReference) {
      m = c.monthReference;
      y = c.yearReference;
    } else {
      const d = new Date(c.validatedAt ?? c.createdAt);
      m = d.getMonth() + 1;
      y = d.getFullYear();
    }
    for (let i = 0; i < numMonths; i++) {
      covered.add(`${y}-${String(m).padStart(2, '0')}`);
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }
  }
  return covered;
}

/** Nombre de mois échus (hors mois courant) non couverts depuis l'adhésion. */
export function computeLateMonths(
  covered: Set<string>,
  joinDate: Date,
  maxLookback = 24,
  now: Date = new Date(),
): number {
  let late = 0;
  let month = now.getMonth(); // mois précédent (getMonth() est 0-indexé = mois courant - 1)
  let year = now.getFullYear();
  if (month < 1) {
    month = 12;
    year--;
  }
  const joinStart = new Date(joinDate.getFullYear(), joinDate.getMonth(), 1);
  for (let i = 0; i < maxLookback; i++) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    if (new Date(year, month - 1, 1) < joinStart) break;
    if (!covered.has(key)) late++;
    month--;
    if (month < 1) {
      month = 12;
      year--;
    }
  }
  return late;
}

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
          approvedAt: true,
          contributions: {
            where: { status: ContributionStatus.VALIDATED, purpose: { in: QUOTA_PURPOSES } },
            select: { monthReference: true, yearReference: true, validatedAt: true, createdAt: true, amount: true },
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
    const covered = buildCoveredMonths(user.contributions, monthlyPrice);
    return computeLateMonths(covered, user.approvedAt || user.createdAt);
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
  async countElectorate(associationId: string, maxLateMonths: number | null | undefined): Promise<number> {
    const key = `${associationId}|${maxLateMonths ?? 'none'}`;
    const now = Date.now();
    const hit = this.electorateCache.get(key);
    if (hit && hit.expiresAt > now) return hit.value;

    const base = { associationId, role: UserRole.MEMBER, status: UserStatus.ACTIVE, deletedAt: null };
    let value: number;

    if (maxLateMonths === null || maxLateMonths === undefined) {
      value = await this.prisma.user.count({ where: base });
    } else {
      const [users, pricing] = await Promise.all([
        this.prisma.user.findMany({
          where: base,
          select: {
            createdAt: true,
            approvedAt: true,
            contributions: {
              where: { status: ContributionStatus.VALIDATED, purpose: { in: QUOTA_PURPOSES } },
              select: { monthReference: true, yearReference: true, validatedAt: true, createdAt: true, amount: true },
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
        const late = computeLateMonths(buildCoveredMonths(u.contributions, price), u.approvedAt || u.createdAt);
        return late <= maxLateMonths;
      }).length;
    }

    if (this.electorateCache.size >= ELECTORATE_CACHE_MAX) this.electorateCache.clear();
    this.electorateCache.set(key, { value, expiresAt: now + ELECTORATE_CACHE_TTL_MS });
    return value;
  }
}
