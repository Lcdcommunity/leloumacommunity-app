// web/lib/languages.ts
//
// v1.1 — 🆕 isFrenchOnlyPath() : /contrat (page publique de signature du contrat) reste en français.
//
// v1.0 — 🆕 NOUVEAU : source unique des langues de l'application.
//   Langues gérées : français (défaut), anglais, portugais, pular (ff).
//   L'espagnol et l'arabe sont retirés ; toute valeur inconnue (ancien
//   localStorage, ancienne préférence « es » / « ar ») retombe sur le français.
//
//   • Aucune dépendance (ni i18next, ni React) : importable partout, y compris
//     dans les utilitaires de formatage de dates et de montants.
//   • Le choix est mémorisé dans localStorage ('i18nextLng') ET dans le cookie
//     'i18next' (lu côté serveur par app/layout.tsx pour <html lang>).
//
export type LangCode = 'fr' | 'en' | 'pt' | 'ff';

export const LANGUAGES: ReadonlyArray<{ code: LangCode; flag: string; label: string }> = [
  { code: 'fr', flag: '🇫🇷', label: 'Français' },
  { code: 'en', flag: '🇬🇧', label: 'English' },
  { code: 'pt', flag: '🇵🇹', label: 'Português' },
  { code: 'ff', flag: '🇬🇳', label: 'Pulaar' },
];

export const DEFAULT_LANG: LangCode = 'fr';
export const LANG_STORAGE_KEY = 'i18nextLng';
export const LANG_COOKIE = 'i18next';
/** Posé quand l'utilisateur choisit LUI-MÊME une langue : elle prime alors sur celle du compte. */
export const LANG_USER_SET_KEY = 'lcd_lang_user_set';

/** 'EN', 'en-GB', 'pt_BR', 'ar', null… → langue supportée (défaut : fr). */
export function normalizeLang(raw?: string | null): LangCode {
  const base = (raw ?? '').trim().toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.some((l) => l.code === base) ? (base as LangCode) : DEFAULT_LANG;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

/** Langue mémorisée sur cet appareil : localStorage, puis cookie, puis français. */
export function readStoredLang(): LangCode {
  try {
    const ls = typeof localStorage !== 'undefined' ? localStorage.getItem(LANG_STORAGE_KEY) : null;
    if (ls) return normalizeLang(ls);
  } catch {
    /* stockage indisponible (navigation privée stricte) */
  }
  return normalizeLang(readCookie(LANG_COOKIE));
}

/** Mémorise la langue (localStorage + cookie) et met à jour <html lang>. */
export function persistLang(lang: LangCode): void {
  if (typeof document === 'undefined') return;
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    /* ignoré */
  }
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; SameSite=Lax`;
  document.documentElement.lang = lang;
  document.documentElement.dir = 'ltr';
}

// Langue ACTIVE de l'interface. Reste 'fr' pendant l'hydratation (le serveur rend en
// français) puis est mise à jour par lib/i18n.ts au changement de langue : ainsi les
// dates / montants rendus côté serveur et côté client restent identiques à l'hydratation.
let activeLang: LangCode = DEFAULT_LANG;

export function setActiveLang(lang: LangCode): void {
  activeLang = lang;
}

export function getActiveLang(): LangCode {
  return activeLang;
}

/** Zones laissées en français : console Grand Chef, textes légaux et contrat (document juridique rédigé en français). */
export function isFrenchOnlyPath(pathname: string): boolean {
  return (
    pathname.startsWith('/system-admin') ||
    pathname.startsWith('/mentions-legales') ||
    pathname.startsWith('/confidentialite') ||
    pathname.startsWith('/contrat')
  );
}

let pularLocale: string | null = null;

/** Langue Intl pour les dates / montants. Le Pular utilise ff-Latn si le navigateur le connaît, sinon le format français. */
export function appLocale(lang?: string | null): string {
  // Console Grand Chef et textes légaux restent en français, dates et montants compris.
  if (!lang && typeof window !== 'undefined' && isFrenchOnlyPath(window.location.pathname)) return 'fr-FR';
  const code = lang ? normalizeLang(lang) : activeLang;
  switch (code) {
    case 'en':
      return 'en-GB';
    case 'pt':
      return 'pt-PT';
    case 'ff':
      if (pularLocale === null) {
        try {
          pularLocale = Intl.DateTimeFormat.supportedLocalesOf(['ff-Latn']).length > 0 ? 'ff-Latn' : 'fr-FR';
        } catch {
          pularLocale = 'fr-FR';
        }
      }
      return pularLocale;
    default:
      return 'fr-FR';
  }
}
