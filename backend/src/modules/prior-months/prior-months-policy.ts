// backend/src/modules/prior-months/prior-months-policy.ts
//
// v1.0 — 🆕 Réglage du rattrapage des mois d'avant l'inscription (activé ou non, jusqu'à combien de mois).
//   Fonctions pures. Il ne limite que les NOUVEAUX versements : ceux déjà enregistrés comptent toujours.
//
import { MAX_PRIOR_MONTHS, type MonthRef } from '../../common/utils/contribution-lateness.util';

export const PRIOR_MONTHS_KEY = 'members.priorMonths';

export interface PriorMonthsSettings {
  enabled: boolean;
  maxMonths: number; // 1..MAX_PRIOR_MONTHS
}

export const DEFAULT_PRIOR_MONTHS: PriorMonthsSettings = { enabled: true, maxMonths: MAX_PRIOR_MONTHS };

export function parsePriorMonthsSettings(value: unknown): PriorMonthsSettings {
  const v = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
  const max = Number(v.maxMonths);
  return {
    enabled: typeof v.enabled === 'boolean' ? v.enabled : DEFAULT_PRIOR_MONTHS.enabled,
    maxMonths: Number.isInteger(max) && max >= 1 && max <= MAX_PRIOR_MONTHS ? max : DEFAULT_PRIOR_MONTHS.maxMonths,
  };
}

/** Motif de refus d'un rattrapage demandé, ou null. Un mois à partir de l'inscription n'est pas un rattrapage. */
export function priorMonthsRefusal(settings: PriorMonthsSettings, ref: MonthRef, start: MonthRef): string | null {
  const before = start.year * 12 + start.month - (ref.year * 12 + ref.month);
  if (before <= 0) return null;
  if (!settings.enabled) return "Le paiement des mois d'avant l'inscription n'est pas activé pour votre association.";
  if (before > settings.maxMonths) {
    return `Votre association permet de remonter au plus ${settings.maxMonths} mois avant l'inscription.`;
  }
  return null;
}
