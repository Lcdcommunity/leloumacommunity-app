// backend/src/modules/profile-completion/profile-completion-policy.ts
//
// v1.0 — 🆕 NOUVEAU : règles PURES (sans base de données, testables) de la complétion du profil membre.
//
//   POURQUOI : l'inscription est volontairement simplifiée (prénom, nom, antenne, e-mail, téléphone, pays, mot de passe).
//   La carte de membre, elle, affiche la photo, le nom, l'année de naissance, l'ORIGINE (commune), la RÉSIDENCE
//   (ville, pays), l'antenne et le « poste occupé » (fonction ou profession). Ces informations sont donc les champs
//   INDISPENSABLES : tant qu'il en manque un, le membre voit une alerte sur son tableau de bord et reçoit un
//   rappel par e-mail tous les `intervalDays` jours (3 par défaut).
//
//   RÉGLAGES (par association — AssociationSetting `members.profileCompletion`, jamais codés en dur) :
//     { "enabled": true, "banner": true, "email": true, "intervalDays": 3, "startAfterDays": 1,
//       "maxPerRun": 300, "requiredFields": ["photo","birthDate","originSubPrefecture","city","country","occupation"] }
//   Coupe-circuit global des e-mails : PROFILE_REMINDERS_ENABLED=false.

export const PROFILE_SETTING_KEY = 'members.profileCompletion';
export const PROFILE_KIND = 'PROFILE_INCOMPLETE';
export const DAY_MS = 24 * 60 * 60 * 1000;

/** Entrée minimale du calcul : les colonnes de `User` utiles (toutes optionnelles). */
export interface ProfileSnapshot {
  profilePhotoFileId?: string | null;
  birthDate?: Date | string | null;
  originSubPrefecture?: string | null;
  originVillage?: string | null;
  city?: string | null;
  country?: string | null;
  addressLine1?: string | null;
  phone?: string | null;
  placeOfBirth?: string | null;
  countryOfBirth?: string | null;
  function?: string | null;
  professionalStatus?: string | null;
}

export interface ProfileFieldDef {
  code: string;
  /** Libellé affiché au membre. */
  label: string;
  /** Bloc de la page de profil où se trouve le champ (ancre `#pf-<section>`). */
  section: 'photo' | 'identite' | 'naissance' | 'poste' | 'adresse';
  /** Pourquoi le champ compte (affiché dans la bannière). */
  usage: string;
  isFilled: (p: ProfileSnapshot) => boolean;
}

const has = (v: unknown): boolean => typeof v === 'string' && v.trim().length > 0;

/** Catalogue de TOUS les champs évaluables ; `requiredFields` du réglage en choisit un sous-ensemble. */
export const FIELD_CATALOG: readonly ProfileFieldDef[] = [
  { code: 'photo', label: 'Photo de profil', section: 'photo', usage: 'Elle apparaît sur votre carte de membre.', isFilled: (p) => has(p.profilePhotoFileId) },
  {
    code: 'birthDate',
    label: 'Date de naissance',
    section: 'naissance',
    usage: 'Votre année de naissance figure sur la carte.',
    isFilled: (p) => {
      if (!p.birthDate) return false;
      const d = p.birthDate instanceof Date ? p.birthDate : new Date(p.birthDate);
      return !Number.isNaN(d.getTime());
    },
  },
  { code: 'originSubPrefecture', label: "Commune d'origine", section: 'naissance', usage: "L'origine figure sur la carte.", isFilled: (p) => has(p.originSubPrefecture) },
  { code: 'city', label: 'Ville de résidence', section: 'adresse', usage: 'La résidence figure sur la carte.', isFilled: (p) => has(p.city) },
  { code: 'country', label: 'Pays de résidence', section: 'adresse', usage: 'La résidence figure sur la carte.', isFilled: (p) => has(p.country) },
  {
    code: 'occupation',
    label: 'Profession ou poste',
    section: 'poste',
    usage: 'Le « poste occupé » figure sur la carte.',
    // Même règle que la carte : fonction dans l'association, à défaut profession / situation.
    isFilled: (p) => has(p.function) || has(p.professionalStatus),
  },
  { code: 'phone', label: 'Téléphone', section: 'identite', usage: "Pour vous joindre en cas de besoin.", isFilled: (p) => has(p.phone) },
  { code: 'placeOfBirth', label: 'Lieu de naissance', section: 'naissance', usage: 'Complète votre état civil.', isFilled: (p) => has(p.placeOfBirth) },
  { code: 'countryOfBirth', label: 'Pays de naissance', section: 'naissance', usage: 'Complète votre état civil.', isFilled: (p) => has(p.countryOfBirth) },
  { code: 'originVillage', label: "Village d'origine", section: 'naissance', usage: 'Précise votre origine.', isFilled: (p) => has(p.originVillage) },
  { code: 'addressLine1', label: 'Adresse de résidence', section: 'adresse', usage: 'Complète votre adresse.', isFilled: (p) => has(p.addressLine1) },
];

const CATALOG_BY_CODE = new Map(FIELD_CATALOG.map((f) => [f.code, f]));

export const DEFAULT_REQUIRED_FIELDS: readonly string[] = ['photo', 'birthDate', 'originSubPrefecture', 'city', 'country', 'occupation'];

export interface ProfileCompletionSettings {
  enabled: boolean;
  /** Alerte sur le tableau de bord du membre. */
  banner: boolean;
  /** Rappels par e-mail. */
  email: boolean;
  /** Intervalle entre deux rappels e-mail (jours). */
  intervalDays: number;
  /** Délai après la création du compte avant le PREMIER rappel (jours) — pas d'e-mail le jour même de l'inscription. */
  startAfterDays: number;
  /** Plafond d'e-mails par association et par exécution (étale l'envoi si beaucoup de profils incomplets). */
  maxPerRun: number;
  requiredFields: string[];
}

export const DEFAULT_PROFILE_SETTINGS: ProfileCompletionSettings = {
  enabled: true,
  banner: true,
  email: true,
  intervalDays: 3,
  startAfterDays: 1,
  maxPerRun: 300,
  requiredFields: [...DEFAULT_REQUIRED_FIELDS],
};

function int(v: unknown, def: number, min: number, max: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function bool(v: unknown, def: boolean): boolean {
  return typeof v === 'boolean' ? v : def;
}

/** Valeur stockée (JSON libre, éventuellement illisible) → réglages sûrs. */
export function resolveProfileSettings(raw: unknown): ProfileCompletionSettings {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const fields = Array.isArray(o.requiredFields)
    ? [...new Set(o.requiredFields.filter((c): c is string => typeof c === 'string' && CATALOG_BY_CODE.has(c)))]
    : [];
  return {
    enabled: bool(o.enabled, DEFAULT_PROFILE_SETTINGS.enabled),
    banner: bool(o.banner, DEFAULT_PROFILE_SETTINGS.banner),
    email: bool(o.email, DEFAULT_PROFILE_SETTINGS.email),
    intervalDays: int(o.intervalDays, DEFAULT_PROFILE_SETTINGS.intervalDays, 1, 60),
    startAfterDays: int(o.startAfterDays, DEFAULT_PROFILE_SETTINGS.startAfterDays, 0, 30),
    maxPerRun: int(o.maxPerRun, DEFAULT_PROFILE_SETTINGS.maxPerRun, 1, 5000),
    requiredFields: fields.length > 0 ? fields : [...DEFAULT_REQUIRED_FIELDS],
  };
}

export interface MissingField {
  code: string;
  label: string;
  section: ProfileFieldDef['section'];
  usage: string;
}

export interface ProfileEvaluation {
  /** Nombre de champs indispensables. */
  total: number;
  filled: number;
  /** 0..100, sur les champs indispensables. */
  percent: number;
  complete: boolean;
  missing: MissingField[];
}

const toMissing = (f: ProfileFieldDef): MissingField => ({ code: f.code, label: f.label, section: f.section, usage: f.usage });

/** Définitions (libellé, section, usage) des champs indispensables du réglage — la page de profil s'en sert pour valider en direct. */
export function requiredFieldDefs(settings: Pick<ProfileCompletionSettings, 'requiredFields'>): MissingField[] {
  return settings.requiredFields
    .map((c) => CATALOG_BY_CODE.get(c))
    .filter((f): f is ProfileFieldDef => !!f)
    .map(toMissing);
}

/** Évalue un profil sur les champs indispensables du réglage. */
export function evaluateProfile(p: ProfileSnapshot, settings: Pick<ProfileCompletionSettings, 'requiredFields'>): ProfileEvaluation {
  const defs = settings.requiredFields.map((c) => CATALOG_BY_CODE.get(c)).filter((f): f is ProfileFieldDef => !!f);
  const missing = defs.filter((f) => !f.isFilled(p)).map(toMissing);
  const total = defs.length;
  const filled = total - missing.length;
  return { total, filled, percent: total === 0 ? 100 : Math.round((filled / total) * 100), complete: missing.length === 0, missing };
}

/** Fenêtre « déjà relancé » : intervalle moins 6 h de marge, pour que le cron quotidien ne dérive pas d'un jour. */
export function reminderWindowStart(intervalDays: number, now: Date = new Date()): Date {
  return new Date(now.getTime() - (intervalDays * 24 - 6) * 60 * 60 * 1000);
}

/** Un premier rappel n'est dû qu'après `startAfterDays` jours d'existence du compte. */
export function isOldEnough(createdAt: Date, startAfterDays: number, now: Date = new Date()): boolean {
  return now.getTime() - createdAt.getTime() >= startAfterDays * DAY_MS - 6 * 60 * 60 * 1000;
}

/** Lien du bouton de l'e-mail : page de profil du site de l'association (domaine), à défaut FRONTEND_URL. */
export function buildProfileUrl(domainName: string | null | undefined, frontendUrl: string | null | undefined): string {
  const path = '/member/profile?completer=1';
  const d = (domainName ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (d) return `https://${d}${path}`;
  const f = (frontendUrl ?? '').split(',')[0]?.trim().replace(/\/+$/, '');
  return f ? `${f}${path}` : path;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Texte (sujet + intro) de l'e-mail de rappel. */
export function buildReminderText(
  ctx: { associationName: string; firstName?: string | null; intervalDays: number },
  missing: MissingField[],
): { subject: string; title: string; intro: string; outro: string } {
  const name = (ctx.firstName ?? '').trim();
  const n = missing.length;
  return {
    subject: `${name ? `${name}, c` : 'C'}omplétez votre profil pour obtenir votre carte de membre`,
    title: 'Complétez votre profil',
    intro:
      `${name ? `Bonjour ${name}` : 'Bonjour'},\n\n` +
      `Votre compte ${ctx.associationName} est actif, mais votre profil n'est pas encore complet : ` +
      `${n === 1 ? 'il manque 1 information' : `il manque ${n} informations`} pour que votre carte de membre soit correctement remplie.`,
    outro: `Cela ne prend qu'une minute. Nous vous le rappellerons tous les ${ctx.intervalDays} jour${ctx.intervalDays > 1 ? 's' : ''} tant que votre profil n'est pas complet.`,
  };
}
