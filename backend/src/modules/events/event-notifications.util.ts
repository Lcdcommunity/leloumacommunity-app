// backend/src/modules/events/event-notifications.util.ts
//
// v1.1 — 🌍 LANGUES : reminderLabel(windowHours, lang?) et le libellé du lieu
//   « En ligne » du .ics suivent la langue du membre (défaut fr = inchangé).
//
// v1.0 — 🆕 NOUVEAU : fonctions PURES (sans base de données) utilisées par
//   EventNotificationsService, isolées pour rester testables :
//   • detectEventChanges   : l'horaire / le lieu a-t-il changé ?
//   • parseReminderWindows : lecture de EVENT_REMINDER_WINDOWS_HOURS ("24,1")
//   • dueReminderWindows   : quelles fenêtres de rappel sont dues maintenant ?
//   • reminderLabel        : « dans 1 h », « dans 24 h », « dans 2 jours »
//   • eventToIcsInput      : événement → entrée du générateur .ics
//
import type { IcsEventInput } from '../../common/utils/ics.util';
import { eventMailTexts } from '../../common/i18n/event-mail-texts';

export type EventLike = {
  id: string;
  title: string;
  description?: string | null;
  type?: string | null;
  startsAt: Date;
  endsAt?: Date | null;
  isOnline?: boolean | null;
  meetingLink?: string | null;
  locationText?: string | null;
  updatedAt?: Date | null;
};

export type EventChanges = { timeChanged: boolean; placeChanged: boolean };

const sameInstant = (a?: Date | null, b?: Date | null): boolean =>
  (a ? a.getTime() : null) === (b ? b.getTime() : null);

const norm = (v?: string | null): string => (v ?? '').trim();

/** Compare l'état avant/après : seuls l'horaire et le lieu/lien déclenchent un avis. */
export function detectEventChanges(
  prev: Pick<EventLike, 'startsAt' | 'endsAt' | 'isOnline' | 'meetingLink' | 'locationText'>,
  next: Pick<EventLike, 'startsAt' | 'endsAt' | 'isOnline' | 'meetingLink' | 'locationText'>,
): EventChanges {
  const timeChanged = !sameInstant(prev.startsAt, next.startsAt) || !sameInstant(prev.endsAt, next.endsAt);
  const placeChanged =
    Boolean(prev.isOnline) !== Boolean(next.isOnline) ||
    norm(prev.meetingLink) !== norm(next.meetingLink) ||
    norm(prev.locationText) !== norm(next.locationText);
  return { timeChanged, placeChanged };
}

/** « 24,1 » → [24, 1] ; valeurs invalides ignorées ; défaut [24, 1]. */
export function parseReminderWindows(raw?: string | null): number[] {
  const parsed = (raw ?? '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 24 * 30);
  const unique = Array.from(new Set(parsed)).sort((a, b) => b - a);
  return unique.length > 0 ? unique : [24, 1];
}

/**
 * Fenêtres (en heures) dont la bande contient l'instant présent :
 * pour une fenêtre h, il faut  (h·60 − bande) < minutes restantes ≤ h·60.
 * La bande rattrape un cron en retard ; elle ne doit pas dépasser l'écart
 * entre deux fenêtres consécutives (24 h → 1 h : 60 min par défaut).
 */
export function dueReminderWindows(
  startsAt: Date,
  now: Date,
  windowsHours: number[],
  bandMinutes = 60,
): number[] {
  const remainingMin = (startsAt.getTime() - now.getTime()) / 60_000;
  if (remainingMin <= 0) return [];
  return windowsHours.filter((h) => {
    const upper = h * 60;
    const lower = Math.max(0, upper - bandMinutes);
    return remainingMin > lower && remainingMin <= upper;
  });
}

/** 1 → « dans 1 h » ; 24 → « dans 24 h » ; 48 → « dans 2 jours » (selon la langue du membre). */
export function reminderLabel(windowHours: number, lang?: string | null): string {
  const t = eventMailTexts(lang).reminderLabel;
  if (windowHours > 24 && windowHours % 24 === 0) {
    return t.days(windowHours / 24);
  }
  return t.hours(windowHours);
}

/** Événement → entrée .ics (UTC) ; lieu = lien si en ligne, sinon le lieu saisi. */
export function eventToIcsInput(event: EventLike, associationDomain?: string | null, lang?: string | null): IcsEventInput {
  const ics = eventMailTexts(lang).ics;
  const online = Boolean(event.isOnline);
  const link = norm(event.meetingLink) || null;
  const place = norm(event.locationText) || null;

  const descriptionParts = [norm(event.description)];
  if (online && link) descriptionParts.push(`${ics.meetingLink} : ${link}`);

  return {
    uid: `event-${event.id}@${associationDomain ? associationDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '') : 'assograndchef'}`,
    title: event.title,
    description: descriptionParts.filter(Boolean).join('\n\n') || null,
    startsAt: event.startsAt,
    endsAt: event.endsAt ?? null,
    location: online ? (link ?? ics.online) : place,
    url: online ? link : null,
    // Augmente à chaque modification (updatedAt est mis à jour par Prisma) :
    // le calendrier du membre remplace l'ancienne version au lieu d'en créer une seconde.
    sequence: event.updatedAt ? Math.floor(event.updatedAt.getTime() / 1000) : 0,
  };
}
