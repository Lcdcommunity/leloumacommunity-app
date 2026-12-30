// backend/src/modules/whatsapp/whatsapp.policy.ts
//
// v1.1 — 🆕 Troisième usage : « cotisation » → mois à régler, montant et consigne de paiement.
//
// v1.0 — 🆕 Règles PURES de WhatsApp (API Cloud de Meta). Même principe que sur Occa'Z : c'est la PERSONNE qui
//   envoie le message ; recevoir est gratuit et prouve qu'elle détient le numéro. Deux usages :
//     • « mot de passe oublié » → le lien de réinitialisation lui est renvoyé sur ce WhatsApp ;
//     • « je vérifie mon numéro : AGC-XXXXXX » → le numéro du compte est marqué vérifié.
//   Sans les 5 variables WHATSAPP_*, la fonction reste éteinte et rien ne change à l'écran.
//
import { createHmac, timingSafeEqual } from 'node:crypto';
import { toInternationalPhone, digitsOf, samePhone } from '../accounts/identifiers';
import { MonthRef, monthIndex } from '../../common/utils/contribution-lateness.util';

export interface WhatsappConfig {
  /** Numéro que les membres contactent (chiffres seuls, avec indicatif). */
  number: string;
  phoneNumberId: string;
  token: string;
  appSecret: string;
  verifyToken: string;
  apiUrl: string;
  /** Préfixe du code de vérification (utile si le numéro est partagé avec une autre application). */
  prefix: string;
}

export function whatsappConfig(env: NodeJS.ProcessEnv = process.env): WhatsappConfig | null {
  const number = String(env.WHATSAPP_NUMBER ?? '').replace(/\D/g, '');
  const phoneNumberId = String(env.WHATSAPP_PHONE_NUMBER_ID ?? '').trim();
  const token = String(env.WHATSAPP_TOKEN ?? '').trim();
  const appSecret = String(env.WHATSAPP_APP_SECRET ?? '').trim();
  const verifyToken = String(env.WHATSAPP_VERIFY_TOKEN ?? '').trim();
  if (!number || !phoneNumberId || !token || !appSecret || !verifyToken) return null;
  return {
    number,
    phoneNumberId,
    token,
    appSecret,
    verifyToken,
    apiUrl: (String(env.WHATSAPP_API_URL ?? '').trim() || 'https://graph.facebook.com/v26.0').replace(/\/$/, ''),
    prefix: (String(env.WHATSAPP_CODE_PREFIX ?? '').replace(/[^A-Za-z]/g, '') || 'AGC').toUpperCase(),
  };
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Signature Meta : sans elle, n'importe qui pourrait se faire passer pour n'importe quel numéro. */
export function validSignature(rawBody: Buffer | undefined, header: string | undefined, appSecret: string): boolean {
  if (!rawBody || !header || !appSecret) return false;
  return safeEqual(header, `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`);
}

// Sans 0/O ni 1/I : le code peut être recopié à la main.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Code propre à un compte, recalculable : aucune table à tenir. Il ne vaut qu'envoyé DEPUIS le numéro du compte. */
export function verifyCode(userId: string, config: Pick<WhatsappConfig, 'appSecret' | 'prefix'>): string {
  const hash = createHmac('sha256', config.appSecret).update(`phone:${userId}`).digest();
  let code = '';
  for (let i = 0; i < 6; i += 1) code += ALPHABET[hash[i] % ALPHABET.length];
  return `${config.prefix}-${code}`;
}

export function waLink(number: string, text: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

/** Lien « Vérifier mon numéro » d'un compte, ou null si WhatsApp n'est pas configuré. */
export function verifyLink(userId: string, env: NodeJS.ProcessEnv = process.env): string | null {
  const config = whatsappConfig(env);
  return config ? waLink(config.number, `Je vérifie mon numéro : ${verifyCode(userId, config)}`) : null;
}

export function isPhoneVerified(phone: string | null | undefined, verifiedDigits: string | null | undefined): boolean {
  return !!phone && !!verifiedDigits && samePhone(phone, `+${verifiedDigits}`);
}

export interface InboundMessage {
  id: string;
  /** Numéro de l'expéditeur, chiffres seuls avec indicatif. */
  from: string;
  text: string;
}

/** Ne garde que les messages texte d'un webhook « messages » dont l'expéditeur a un numéro. */
export function readMessages(body: unknown): InboundMessage[] {
  const out: InboundMessage[] = [];
  const entries = (body as { entry?: unknown[] })?.entry;
  for (const entry of Array.isArray(entries) ? entries : []) {
    const changes = (entry as { changes?: unknown[] })?.changes;
    for (const change of Array.isArray(changes) ? changes : []) {
      const c = change as { field?: string; value?: { messages?: unknown[] } };
      if (c?.field !== 'messages') continue;
      for (const raw of Array.isArray(c.value?.messages) ? c.value!.messages! : []) {
        const m = raw as { id?: string; from?: string; type?: string; text?: { body?: string } };
        const from = String(m?.from ?? '').replace(/\D/g, '');
        if (m?.type !== 'text' || from.length < 8) continue;
        out.push({ id: String(m.id ?? ''), from, text: String(m.text?.body ?? '').slice(0, 300) });
      }
    }
  }
  return out;
}

export type Intent = { type: 'verify'; code: string } | { type: 'reset' } | { type: 'dues' };

/** Que demande la personne ? Tout autre message est ignoré (aucune réponse, donc aucun coût). */
export function detectIntent(text: string, prefix: string): Intent | null {
  const code = new RegExp(`\\b${prefix}[-\\s]?([A-Z2-9]{6})\\b`, 'i').exec(text);
  if (code) return { type: 'verify', code: `${prefix}-${code[1].toUpperCase()}` };
  if (/mot de passe|\bmdp\b|password|palavra-passe|\bsenha\b|contrase/i.test(text)) return { type: 'reset' };
  return /\bcotis|\bmensualit|\bcontribution|\bquotas?\b|\bcuotas?\b|\bsolde\b/i.test(text) ? { type: 'dues' } : null;
}

/** Noms de domaine cités dans le message (« … sur leloumacommunity.com ») : sert à choisir l'association. */
export function domainsIn(text: string): string[] {
  return (text.toLowerCase().match(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/g) ?? []).map((d) => d.replace(/^www\./, ''));
}

/**
 * STRICT, avant d'envoyer un lien de réinitialisation : l'expéditeur est-il exactement le numéro du compte ?
 * Un numéro enregistré sans indicatif est complété avec celui du pays de résidence ; sinon on refuse, car un
 * « 06 12 34 56 78 » français et un « +224 612 34 56 78 » guinéen finissent par les mêmes chiffres.
 */
export function ownsNumber(stored: string | null | undefined, from: string, dial?: string | null): boolean {
  const sender = `+${from}`;
  const international = toInternationalPhone(stored);
  if (international) return international === sender;
  const local = digitsOf(stored);
  return !!dial && local.length >= 7 && toInternationalPhone(`${dial}${local}`) === sender;
}

const MONTH_NAMES = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export function monthLabel(ref: MonthRef): string {
  return `${MONTH_NAMES[ref.month - 1]} ${ref.year}`;
}

/** « mars 2026, juin à août 2026 et novembre 2026 » : les mois qui se suivent sont regroupés. */
export function periodsLabel(months: MonthRef[]): string {
  const runs: Array<[MonthRef, MonthRef]> = [];
  for (const m of months) {
    const last = runs[runs.length - 1];
    if (last && monthIndex(m) === monthIndex(last[1]) + 1) last[1] = m;
    else runs.push([m, m]);
  }
  const parts = runs.map(([a, b]) => {
    if (a === b) return monthLabel(a);
    return `${a.year === b.year ? MONTH_NAMES[a.month - 1] : monthLabel(a)} à ${monthLabel(b)}`;
  });
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}`;
}

export interface DuesContext {
  firstName: string;
  associationName: string;
  late: MonthRef[];
  paidUntil: MonthRef | null;
  monthlyPrice: number;
  currency: string;
  pending: number;
  paymentMethod: string;
  paymentPhone: string;
  url: string;
}

export function duesMessage(c: DuesContext): string {
  const pending =
    c.pending > 0 ? `⏳ ${c.pending} versement${c.pending > 1 ? 's' : ''} en attente de validation par un administrateur.` : '';

  if (c.late.length === 0) {
    const until = c.paidUntil ? ` (payées jusqu'à ${monthLabel(c.paidUntil)})` : '';
    return [`✅ Bonjour ${c.firstName}, vous êtes à jour de vos cotisations ${c.associationName}${until}. Merci !`, pending]
      .filter(Boolean)
      .join('\n');
  }

  const amount =
    c.monthlyPrice > 0
      ? `Montant : ${new Intl.NumberFormat('fr-FR', { style: 'currency', currency: c.currency }).format(c.late.length * c.monthlyPrice)}`
      : '';
  return [
    `Bonjour ${c.firstName}, cotisations ${c.associationName} : ${c.late.length >= 24 ? 'au moins ' : ''}${c.late.length} mois à régler (${periodsLabel(c.late)}).`,
    amount,
    pending,
    c.paymentPhone ? `Paiement : ${c.paymentMethod} au ${c.paymentPhone}.` : '',
    c.url ? `Détail : ${c.url}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
