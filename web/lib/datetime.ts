// web/lib/datetime.ts
//
// v1.0 — 🆕 NOUVEAU : dates d'événements sans décalage horaire.
//   • toDatetimeLocalValue() : valeur d'un <input type="datetime-local"> à partir
//     d'une date ISO (UTC). L'ancien code utilisait toISOString().slice(0, 16),
//     qui donne l'heure UTC : à l'ouverture d'un événement en modification, le
//     champ affichait une autre heure que la fiche, et un nouvel enregistrement
//     décalait l'événement de l'écart UTC (ex. -1 h à Paris) à CHAQUE édition.
//   • formatEventDateTime() : « 11/11/2026 à 11:58 » dans le fuseau de l'appareil
//     (même heure que celle de l'email, calculée avec le fuseau du membre).
//   • getBrowserTimeZone() : fuseau IANA de l'appareil (ex. « Africa/Conakry »).
//   • getBrowserTimeZoneLabel() / formatEventDateTimeWithZone() : « heure de
//     Conakry, UTC+0 » — pour que chacun sache de quelle heure on parle (fiches
//     d'événements, formulaire de saisie).
//

import { appLocale, getActiveLang, type LangCode } from './languages';

// Mots de liaison par langue (le français reste strictement identique à v1.0).
const JOINER: Record<LangCode, string> = { fr: ' à ', en: ' at ', pt: ' às ', ff: ' e ' };
const ZONE_WORD: Record<LangCode, (city: string) => string> = {
  fr: (c) => `heure de ${c}`,
  en: (c) => `${c} time`,
  pt: (c) => `hora de ${c}`,
  ff: (c) => `wakkati ${c}`,
};

/** Valeur « YYYY-MM-DDTHH:mm » en heure LOCALE, pour <input type="datetime-local">. */
export function toDatetimeLocalValue(iso: string | Date | null | undefined): string {
  if (!iso) return '';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

/** Date + heure de l'événement dans le fuseau de l'appareil : « 11/11/2026 à 11:58 ». */
export function formatEventDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return '-';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return '-';
  const datePart = d.toLocaleDateString(appLocale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
  const timePart = d.toLocaleTimeString(appLocale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${datePart}${JOINER[getActiveLang()]}${timePart}`;
}

/** Fuseau IANA de l'appareil, ou null s'il est indisponible. */
export function getBrowserTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** « heure de Conakry, UTC+0 » (fuseau de l'appareil), ou '' si indisponible. */
export function getBrowserTimeZoneLabel(at: Date = new Date()): string {
  const tz = getBrowserTimeZone();
  if (!tz) return '';
  const city = (tz.split('/').pop() ?? tz).replace(/_/g, ' ');
  let offset = '';
  try {
    offset =
      new Intl.DateTimeFormat(appLocale(), { timeZone: tz, timeZoneName: 'shortOffset' })
        .formatToParts(at)
        .find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch {
    offset = '';
  }
  return `${ZONE_WORD[getActiveLang()](city)}${offset ? `, ${offset}` : ''}`;
}

/** « 11/11/2026 à 11:58 (heure de Conakry, UTC+0) » dans le fuseau de l'appareil. */
export function formatEventDateTimeWithZone(iso: string | Date | null | undefined): string {
  const base = formatEventDateTime(iso);
  if (base === '-') return base;
  const d = typeof iso === 'string' ? new Date(iso as string) : (iso as Date);
  const label = getBrowserTimeZoneLabel(d);
  return label ? `${base} (${label})` : base;
}
