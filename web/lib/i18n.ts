// web/lib/i18n.ts
//
// v2.0 — 🌍 REFONTE : l'application fonctionne en français, anglais, portugais et
//   pular (ff) ; l'espagnol et l'arabe sont retirés.
//
//   Architecture :
//   • Les textes de l'interface sont écrits en français dans le code. Les fichiers
//     locales/{en,pt,ff}.json sont des dictionnaires « phrase française → traduction »
//     (clés plates, sans séparateur) ; les clés pointées historiques
//     (settings.*, login.*, signup.*) y figurent aussi.
//   • t('clé') / t('clé', 'défaut français') retombent sur le français si une clé
//     manque ; components/DomTranslator.tsx traduit ensuite tout texte français
//     restant à l'écran à partir du même dictionnaire (voir lib/dom-translator.ts).
//   • Seul le français est dans le bundle initial ; en / pt / ff sont chargés à la
//     demande (≈ 130 Ko chacun) au moment où l'utilisateur les choisit.
//   • Pas de détection via la langue du navigateur : le français reste la langue
//     par défaut tant que l'utilisateur (ou son compte) n'en a pas choisi une autre.
//
'use client';

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import fr from '../locales/fr.json';
import {
  DEFAULT_LANG,
  LANG_USER_SET_KEY,
  persistLang,
  normalizeLang,
  readStoredLang,
  setActiveLang,
  type LangCode,
} from './languages';

const loaders: Record<Exclude<LangCode, 'fr'>, () => Promise<{ default: Record<string, string> }>> = {
  en: () => import('../locales/en.json'),
  pt: () => import('../locales/pt.json'),
  ff: () => import('../locales/ff.json'),
};

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources: { fr: { translation: fr } },
    lng: DEFAULT_LANG,
    fallbackLng: DEFAULT_LANG,
    supportedLngs: ['fr', 'en', 'pt', 'ff'],
    nonExplicitSupportedLngs: false,
    keySeparator: false, // les clés sont des phrases françaises ou des clés pointées à plat
    nsSeparator: false,
    interpolation: { escapeValue: false },
    returnEmptyString: false,
    react: { useSuspense: false },
  });

  i18n.on('languageChanged', (lng) => setActiveLang(normalizeLang(lng)));
}

/** Charge le dictionnaire d'une langue (une seule fois). */
export async function loadLanguage(lang: LangCode): Promise<void> {
  if (lang === 'fr' || i18n.hasResourceBundle(lang, 'translation')) return;
  const mod = await loaders[lang]();
  i18n.addResourceBundle(lang, 'translation', mod.default ?? (mod as unknown as Record<string, string>), true, true);
}

// Quand l'utilisateur choisit lui-même sa langue dans un formulaire (connexion, inscription,
// paramètres), on ne remonte PAS l'arbre : ce qu'il a déjà saisi est conservé. Le
// démarrage et la synchronisation avec le compte, eux, remontent l'arbre (dates correctes).
let skipRemountOnce = false;
export function consumeSkipRemount(): boolean {
  const v = skipRemountOnce;
  skipRemountOnce = false;
  return v;
}

/**
 * Change la langue de l'application : charge le dictionnaire, bascule i18next et
 * mémorise le choix (localStorage + cookie + <html lang>).
 * `byUser` = vrai quand c'est l'utilisateur qui choisit (il prime alors sur la
 * langue enregistrée sur son compte — voir hooks/useLanguageSync.ts) ; l'arbre n'est
 * alors pas remonté (ses saisies en cours sont conservées).
 */
export async function changeAppLanguage(raw: string, opts: { byUser?: boolean } = {}): Promise<LangCode> {
  const lang = normalizeLang(raw);
  try {
    await loadLanguage(lang);
  } catch (err) {
    console.error('[i18n] Chargement de la langue impossible, retour au français :', err);
    await i18n.changeLanguage(DEFAULT_LANG);
    persistLang(DEFAULT_LANG);
    return DEFAULT_LANG;
  }
  skipRemountOnce = !!opts.byUser;
  await i18n.changeLanguage(lang);
  skipRemountOnce = false;
  persistLang(lang);
  if (opts.byUser) {
    try {
      localStorage.setItem(LANG_USER_SET_KEY, '1');
    } catch {
      /* ignoré */
    }
  }
  return lang;
}

/** Au démarrage (après hydratation) : applique la langue mémorisée sur l'appareil. */
export async function bootLanguage(): Promise<LangCode> {
  const stored = readStoredLang();
  if (stored === i18n.language) {
    persistLang(stored);
    return stored;
  }
  return changeAppLanguage(stored);
}

export default i18n;
