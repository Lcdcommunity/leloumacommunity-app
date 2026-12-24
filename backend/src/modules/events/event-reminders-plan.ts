// backend/src/modules/events/event-reminders-plan.ts
//
// v1.0 — 🆕 NOUVEAU : règles PURES (sans base de données) qui décident QUAND le cron des rappels
//   d'événements doit réellement interroger la base.
//   Pourquoi : interroger la base toutes les 10 minutes l'empêchait de s'endormir (Neon s'endort après
//   5 minutes sans requête) et consommait le quota de calcul du mois — base suspendue, site hors service.
//

/** Même borne que EventNotificationsService.runDueReminders (EVENT_REMINDER_BAND_MINUTES). */
function bandMinutes(raw?: string): number {
  return Math.min(Math.max(Number(raw) || 60, 10), 720);
}

/**
 * Délai maximal entre deux lectures de la base (EVENT_REMINDER_REFRESH_MINUTES, défaut 60).
 * Jamais plus grand que la bande de rattrapage : sinon un rappel pourrait être manqué.
 */
export function refreshMinutes(raw?: string, bandRaw?: string): number {
  const wanted = Number(raw) || 60;
  return Math.min(Math.max(wanted, 10), bandMinutes(bandRaw));
}

/** Instants (ms) à venir auxquels un rappel deviendra dû. */
export function upcomingDueTimes(startsAt: Date[], windowsHours: number[], now: number): number[] {
  return startsAt
    .flatMap((date) => windowsHours.map((hours) => date.getTime() - hours * 3_600_000))
    .filter((due) => due > now)
    .sort((a, b) => a - b);
}

/**
 * Faut-il lire la base à ce passage ? Oui au démarrage, quand un rappel prévu est arrivé à échéance,
 * ou quand la dernière lecture est trop ancienne (nouveaux événements, horaires modifiés).
 */
export function shouldQuery(lastRunAt: number | null, plan: number[], now: number, refresh: number): boolean {
  if (lastRunAt === null) return true;
  // Une minute de tolérance : le cron ne tombe pas à la milliseconde près.
  if (now - lastRunAt >= (refresh - 1) * 60_000) return true;
  return plan.some((due) => due <= now);
}
