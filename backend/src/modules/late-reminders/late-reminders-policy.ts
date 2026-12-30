// backend/src/modules/late-reminders/late-reminders-policy.ts
// 🔥 MODIFIÉ (12/2026) : connexion par téléphone : l'e-mail d'un compte est devenu facultatif.
//
// v1.0 — 🆕 NOUVEAU : règles PURES (sans base de données, testables) des relances de cotisation en retard :
//   lecture des réglages d'une association, fabrication du message (court, clair), lien de clic, filtre texte.
//
export const LATE_SETTING_KEY = 'members.lateReminders';
export const LATE_KIND = 'LATE_PAYMENT';
const DAY_MS = 24 * 60 * 60 * 1000;

export interface LateReminderSettings {
  /** Relance automatique hebdomadaire (désactivée par défaut : opt-in par association). */
  enabled: boolean;
  /** Jours entre deux relances d'un même membre (1..60, défaut 7). */
  intervalDays: number;
  /** Retard minimal en mois pour être relancé / bandeau affiché (1..24, défaut 1). */
  minLateMonths: number;
  /** Envoyer aussi une notification push (sinon : notification dans l'application seulement). */
  push: boolean;
  /** Bandeau en tête de l'accueil membre tant que le membre est en retard. */
  banner: boolean;
  /** Titre (vide = « {association} a besoin de vous ! »). Variables : {association} {prenom}. */
  title: string;
  /** Message complet (vide = message par défaut). Variables : {association} {prenom} {mode} {numero}. */
  message: string;
  /** Mode de paiement affiché (ex. « Orange Money »). */
  paymentMethod: string;
  /** Numéro à créditer (ex. « +224628400056 »). Vide = pas de consigne de paiement dans le message. */
  paymentPhone: string;
}

export const DEFAULT_LATE_SETTINGS: LateReminderSettings = {
  enabled: false,
  intervalDays: 7,
  minLateMonths: 1,
  push: true,
  banner: true,
  title: '',
  message: '',
  paymentMethod: 'Orange Money',
  paymentPhone: '',
};

export const MAX_TEXT = 400;

function str(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  return v.replace(/\s+/g, ' ').trim().slice(0, max);
}

function intIn(v: unknown, min: number, max: number): number | null {
  const n = Number(v);
  return v !== undefined && v !== null && v !== '' && Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** Numéro de téléphone : « + » éventuel puis chiffres/espaces/points/tirets, 6 à 20 caractères utiles. */
export function cleanPhone(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (t === '') return '';
  if (!/^\+?[0-9 .\-()]{6,24}$/.test(t)) return null;
  const digits = t.replace(/\D/g, '');
  return digits.length >= 6 && digits.length <= 16 ? t : null;
}

/** Réglage brut → réglage valide ; toute valeur hors bornes retombe sur la valeur par défaut. */
export function resolveLateSettings(raw: unknown): LateReminderSettings {
  const s: LateReminderSettings = { ...DEFAULT_LATE_SETTINGS };
  if (!raw || typeof raw !== 'object') return s;
  const o = raw as Record<string, unknown>;
  if (typeof o.enabled === 'boolean') s.enabled = o.enabled;
  if (typeof o.push === 'boolean') s.push = o.push;
  if (typeof o.banner === 'boolean') s.banner = o.banner;
  s.intervalDays = intIn(o.intervalDays, 1, 60) ?? s.intervalDays;
  s.minLateMonths = intIn(o.minLateMonths, 1, 24) ?? s.minLateMonths;
  s.title = str(o.title, 120) ?? s.title;
  s.message = str(o.message, MAX_TEXT) ?? s.message;
  s.paymentMethod = str(o.paymentMethod, 40) || s.paymentMethod;
  const phone = cleanPhone(o.paymentPhone);
  if (phone !== null) s.paymentPhone = phone;
  return s;
}

export interface MessageContext {
  associationName: string;
  firstName?: string | null;
}

function fill(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{(association|prenom|mode|numero)\}/g, (_, k: string) => vars[k] ?? '').replace(/\s+/g, ' ').trim();
}

/** Message court et clair : titre + corps (identiques pour la notification push et le bandeau). */
export function buildLateMessage(
  settings: LateReminderSettings,
  ctx: MessageContext,
  override?: { title?: string | null; message?: string | null },
): { title: string; body: string } {
  const vars = {
    association: ctx.associationName,
    prenom: ctx.firstName?.trim() || '',
    mode: settings.paymentMethod,
    numero: settings.paymentPhone,
  };
  const titleTpl = (override?.title ?? '').trim() || settings.title || '{association} a besoin de vous !';
  const messageTpl = (override?.message ?? '').trim() || settings.message;
  let body: string;
  if (messageTpl) {
    body = fill(messageTpl, vars);
  } else if (settings.paymentPhone) {
    body = `Régularisez votre situation par ${settings.paymentMethod} au ${settings.paymentPhone}. Des populations souffrent : donnons-nous la main pour les aider.`;
  } else {
    body = 'Merci de régulariser votre situation de cotisation. Des populations souffrent : donnons-nous la main pour les aider.';
  }
  return { title: fill(titleTpl, vars).slice(0, 120), body: body.slice(0, MAX_TEXT) };
}

/** Lien ouvert au clic : le site (domaine) de l'association, espace membre — la connexion est demandée si besoin. */
export function buildClickUrl(domainName: string | null | undefined, frontendUrl: string | null | undefined): string {
  const path = '/member?rappel=1';
  const d = (domainName ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (d) return `https://${d}${path}`;
  const f = (frontendUrl ?? '').split(',')[0]?.trim().replace(/\/+$/, '');
  return f ? `${f}${path}` : path;
}

/** Fenêtre « déjà relancé » : intervalle moins 6 h de marge, pour que le cron quotidien ne dérive pas d'un jour par semaine. */
export function reminderWindowStart(intervalDays: number, now: Date = new Date()): Date {
  return new Date(now.getTime() - (intervalDays * 24 - 6) * 60 * 60 * 1000);
}
export { DAY_MS };

function norm(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export interface SearchableMember {
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
}

/** Filtre texte unique : tous les mots doivent se retrouver dans nom, prénom, e-mail ou téléphone (chiffres seuls pour le numéro). */
export function matchesQuery(m: SearchableMember, query: string | undefined | null): boolean {
  const q = (query ?? '').trim();
  if (!q) return true;
  const hay = norm(`${m.firstName} ${m.lastName} ${m.lastName} ${m.firstName} ${m.email ?? ''}`);
  const phoneDigits = (m.phone ?? '').replace(/\D/g, '');
  const qDigits = q.replace(/\D/g, '');
  if (qDigits.length >= 3 && /^[+\d\s.\-()]+$/.test(q) && phoneDigits.includes(qDigits)) return true;
  return norm(q).split(/\s+/).filter(Boolean).every((w) => {
    if (hay.includes(w)) return true;
    const d = w.replace(/\D/g, '');
    return d.length >= 3 && phoneDigits.includes(d);
  });
}
