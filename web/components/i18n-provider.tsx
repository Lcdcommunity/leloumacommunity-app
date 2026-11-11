// web/components/i18n-provider.tsx
//
// v2.0 — 🌍 LANGUES : fr · en · pt · ff.
//   • Applique au démarrage la langue mémorisée sur l'appareil (le premier rendu reste
//     en français pour correspondre au HTML du serveur : pas d'erreur d'hydratation).
//   • Au démarrage et à la synchronisation avec le compte, l'arbre est remonté (key) pour
//     que dates et montants se recalculent dans la bonne langue. Quand l'utilisateur
//     choisit lui-même sa langue dans un formulaire, il n'est PAS remonté : ses saisies
//     restent (les textes se traduisent à l'écran, les pages suivantes se formatent
//     dans la nouvelle langue).
//   • Monte <DomTranslator /> qui traduit les textes français restants à l'écran.
//
'use client';

import { Fragment, useEffect, useState } from 'react';
import i18n, { bootLanguage, consumeSkipRemount } from '../lib/i18n';
import { normalizeLang, type LangCode } from '../lib/languages';
import DomTranslator from './DomTranslator';

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLang] = useState<LangCode>('fr');

  useEffect(() => {
    const onChanged = (lng: string) => {
      // choix de l'utilisateur dans un formulaire : on garde ses saisies (pas de remontage)
      if (consumeSkipRemount()) return;
      setLang(normalizeLang(lng));
    };
    i18n.on('languageChanged', onChanged);
    void bootLanguage().finally(() => {
      // Sécurité : quoi qu'il arrive, le contenu ne reste jamais masqué.
      document.documentElement.removeAttribute('data-i18n-pending');
    });
    return () => {
      i18n.off('languageChanged', onChanged);
    };
  }, []);

  return (
    <>
      <DomTranslator />
      <Fragment key={lang}>{children}</Fragment>
    </>
  );
}
