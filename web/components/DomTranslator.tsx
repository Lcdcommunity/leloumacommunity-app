// web/components/DomTranslator.tsx
//
// v1.1 — 🔧 zone exclue lue sur l'URL courante (plus d'écriture de ref pendant le rendu).
//
// v1.0 — 🆕 NOUVEAU : applique la langue choisie à tout l'écran (voir lib/dom-translator.ts).
//   • Se met à jour à chaque changement de langue et de page (la console Grand Chef et
//     les textes légaux restent en français : zone exclue).
//   • useLayoutEffect : la traduction est posée avant l'affichage, sans éclair de français.
//   • Retire data-i18n-pending (posé par app/layout.tsx pour masquer l'éclair de français
//     au chargement) dès la première passe.
//   • Ne rend rien.
//
'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { DomTranslator as Core, isExcludedPath, type Dictionary } from '../lib/dom-translator';
import { normalizeLang } from '../lib/languages';

const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export default function DomTranslator() {
  const { i18n } = useTranslation();
  const pathname = usePathname();
  const excluded = isExcludedPath(pathname ?? '');
  const coreRef = useRef<Core | null>(null);

  useIsoLayoutEffect(() => {
    if (!coreRef.current) {
      coreRef.current = new Core(
        () => (typeof document === 'undefined' ? null : document.body),
        () => typeof window !== 'undefined' && isExcludedPath(window.location.pathname),
      );
    }
    const lang = normalizeLang(i18n.language);
    const dict =
      lang === 'fr' ? null : (i18n.getResourceBundle(lang, 'translation') as Dictionary | undefined) ?? null;
    coreRef.current.apply(dict);
    document.documentElement.removeAttribute('data-i18n-pending');
  }, [i18n.language, excluded, i18n]);

  useEffect(() => {
    const core = coreRef.current;
    return () => core?.destroy();
  }, []);

  return null;
}
