// backend/src/modules/jobs/late-alerts-policy.ts
//
// v1.0 — 🆕 NOUVEAU : règles PURES (sans base de données) de l'alerte hebdomadaire « retards de cotisation »
//   envoyée aux admins d'antenne : réglage par association et rédaction du message.
//   Le calcul du retard, lui, reste dans common/utils/contribution-lateness.util.ts (règle unique).
//
//   Réglage facultatif — AssociationSetting clé `members.lateAlerts` :
//     { "enabled": true, "minLateMonths": 3 }
//
export const LATE_ALERT_SETTING_KEY = 'members.lateAlerts';

/** Nombre de noms cités dans le message (le reste est résumé par « et N autres »). */
const MAX_NAMES = 5;

export interface LateAlertSettings {
  enabled: boolean;
  /** Retard minimal en mois ÉCHUS pour figurer dans l'alerte (1..24). */
  minLateMonths: number;
}

export const DEFAULT_LATE_ALERT_SETTINGS: LateAlertSettings = { enabled: true, minLateMonths: 3 };

export function resolveLateAlertSettings(raw: unknown): LateAlertSettings {
  const s: LateAlertSettings = { ...DEFAULT_LATE_ALERT_SETTINGS };
  if (!raw || typeof raw !== 'object') return s;
  const o = raw as Record<string, unknown>;
  if (typeof o.enabled === 'boolean') s.enabled = o.enabled;
  const n = Number(o.minLateMonths);
  if (Number.isInteger(n) && n >= 1 && n <= 24) s.minLateMonths = n;
  return s;
}

export interface LateAlertMember {
  firstName: string;
  lastName: string;
  lateMonths: number;
}

/** Message de l'alerte : nombre exact, antenne, seuil réel et noms (les plus en retard d'abord). */
export function buildLateAlertMessage(
  antennaName: string,
  members: LateAlertMember[],
  minLateMonths: number,
): string {
  const sorted = [...members].sort((a, b) => b.lateMonths - a.lateMonths || a.lastName.localeCompare(b.lastName));
  const names = sorted
    .slice(0, MAX_NAMES)
    .map((m) => `${m.firstName} ${m.lastName} (${m.lateMonths} mois)`)
    .join(', ');
  const rest = sorted.length - MAX_NAMES;
  const more = rest > 0 ? ` et ${rest} autre${rest > 1 ? 's' : ''}` : '';
  const who = sorted.length > 1 ? `${sorted.length} membres ont` : '1 membre a';
  return `Antenne ${antennaName} : ${who} au moins ${minLateMonths} mois de retard de cotisation : ${names}${more}.`;
}
