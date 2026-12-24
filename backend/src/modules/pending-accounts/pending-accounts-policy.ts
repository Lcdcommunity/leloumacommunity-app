// backend/src/modules/pending-accounts/pending-accounts-policy.ts
//
// v1.0 — 🆕 NOUVEAU : règles pures (sans base ni SMTP) du rappel « comptes en attente de validation ».
//

export const REMINDER_SETTING_KEY = 'accounts.pendingReminder';
export const REMINDER_KIND = 'PENDING_ACCOUNTS_REMINDER';
export const MAX_DAYS = 60;
const DAY = 86_400_000;
/** Le cron passe une fois par jour : sans cette marge, quelques secondes d'écart décaleraient d'un jour entier. */
const CRON_TOLERANCE = DAY / 2;

export interface PendingReminderSettings {
  enabled: boolean;
  /** Attente (jours) à partir de laquelle le super admin est prévenu. */
  delayDays: number;
  /** Tant que rien ne bouge, nouveau rappel tous les N jours. */
  repeatDays: number;
}

export const DEFAULT_SETTINGS: PendingReminderSettings = { enabled: true, delayDays: 5, repeatDays: 5 };

export interface PendingAccount {
  id: string;
  name: string;
  antenna: string | null;
  since: Date;
}

const days = (value: unknown, fallback: number): number => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_DAYS) : fallback;
};

export function normalizeSettings(raw: unknown, base: PendingReminderSettings = DEFAULT_SETTINGS): PendingReminderSettings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    enabled: typeof o.enabled === 'boolean' ? o.enabled : base.enabled,
    delayDays: days(o.delayDays, base.delayDays),
    repeatDays: days(o.repeatDays, base.repeatDays),
  };
}

export const overdueCutoff = (settings: PendingReminderSettings, now: Date): Date =>
  new Date(now.getTime() - settings.delayDays * DAY);

export const waitingDays = (since: Date, now: Date): number => Math.floor((now.getTime() - since.getTime()) / DAY);

/**
 * Faut-il écrire à ce super admin ?
 *   • un compte vient de dépasser le délai et n'a encore figuré dans aucun rappel → oui, tout de suite ;
 *   • sinon, seulement si le dernier rappel date d'au moins `repeatDays` jours.
 */
export function isReminderDue(
  overdueIds: string[],
  history: Array<{ at: Date; accountIds: string[] }>,
  settings: PendingReminderSettings,
  now: Date,
): boolean {
  if (overdueIds.length === 0) return false;
  const announced = new Set(history.flatMap((h) => h.accountIds));
  if (overdueIds.some((id) => !announced.has(id))) return true;
  const last = Math.max(...history.map((h) => h.at.getTime()));
  return now.getTime() - last >= settings.repeatDays * DAY - CRON_TOLERANCE;
}

export function buildApprovalsUrl(domainName: string | null | undefined, frontendUrl: string | null | undefined): string {
  const path = '/super-admin/approvals';
  const d = (domainName ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (d) return `https://${d}${path}`;
  const f = (frontendUrl ?? '').split(',')[0]?.trim().replace(/\/+$/, '');
  return f ? `${f}${path}` : path;
}

export const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const frDate = (d: Date): string =>
  d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MAX_LISTED = 20;

export function buildEmail(params: {
  associationName: string;
  firstName?: string | null;
  accounts: PendingAccount[];
  delayDays: number;
  url: string;
  now: Date;
  test?: boolean;
}): { subject: string; html: string; text: string; title: string; summary: string } {
  const { accounts, delayDays, url, now } = params;
  const n = accounts.length;
  const title = `${n} compte${n > 1 ? 's' : ''} en attente de validation`;
  const subject = `${params.test ? '[Test] ' : ''}${params.associationName} : ${title}`;
  const hello = `Bonjour${params.firstName ? ` ${params.firstName}` : ''},`;
  const summary = `${n > 1 ? `${n} comptes attendent` : 'Un compte attend'} une validation depuis au moins ${delayDays} jour${delayDays > 1 ? 's' : ''}.`;
  const intro = `${summary} Tant qu'ils ne sont pas validés, ces membres ne peuvent pas accéder à la plateforme.`;
  const listed = accounts.slice(0, MAX_LISTED);
  const rest = n - listed.length;
  const detail = (a: PendingAccount) => {
    const d = waitingDays(a.since, now);
    return `${a.antenna ? `${a.antenna} · ` : ''}depuis le ${frDate(a.since)} (${d} jour${d > 1 ? 's' : ''})`;
  };

  const rows = listed
    .map(
      (a) =>
        `<div style="padding:12px 16px;border-bottom:1px solid #EEF0F4;font-family:${FONT};">` +
        `<div style="font-size:15px;font-weight:700;color:#111827;">${escapeHtml(a.name)}</div>` +
        `<div style="font-size:13px;color:#6B7280;">${escapeHtml(detail(a))}</div></div>`,
    )
    .join('');
  const p = (s: string) =>
    `<p style="margin:0 0 16px;font-family:${FONT};font-size:15px;line-height:1.6;color:#1F2937;">${escapeHtml(s)}</p>`;
  const safeUrl = escapeHtml(url);

  const html = `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:24px 12px;background-color:#EEF1F6;">
  <div style="max-width:560px;margin:0 auto;background-color:#FFFFFF;border:1px solid #E2E5EC;border-radius:16px;padding:28px 22px;">
    <div style="font-family:${FONT};font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#991B1B;">${escapeHtml(params.associationName)}</div>
    <h1 style="margin:8px 0 18px;font-family:${FONT};font-size:20px;line-height:1.3;color:#111827;">${escapeHtml(title)}</h1>
    ${p(hello)}${p(intro)}
    <div style="border:1px solid #E5E7EB;border-radius:12px;overflow:hidden;margin:0 0 20px;">${rows}</div>
    ${rest > 0 ? p(`… et ${rest} autre${rest > 1 ? 's' : ''}.`) : ''}
    <a href="${safeUrl}" style="display:inline-block;padding:14px 26px;border-radius:12px;background-color:#991B1B;font-family:${FONT};font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;">Voir les comptes à valider</a>
    <p style="margin:18px 0 0;font-family:${FONT};font-size:12px;line-height:1.5;color:#9CA3AF;word-break:break-all;">Si le bouton ne fonctionne pas : <a href="${safeUrl}" style="color:#6B7280;">${safeUrl}</a></p>
  </div>
</body>
</html>`;

  const text =
    `${hello}\n\n${intro}\n\n${listed.map((a) => `- ${a.name} — ${detail(a)}`).join('\n')}` +
    `${rest > 0 ? `\n… et ${rest} autre(s).` : ''}\n\nVoir les comptes à valider : ${url}`;

  return { subject, html, text, title, summary };
}
