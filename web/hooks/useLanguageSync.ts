// web/hooks/useLanguageSync.ts
//
// v1.0 — 🆕 NOUVEAU : synchronise la langue de l'interface avec celle du compte.
//   - Si le membre a choisi une langue sur cet appareil (réglages ou inscription) mais que
//     le compte en a une autre, on met le compte à jour (la langue des emails suit).
//   - Sinon (nouvel appareil, reconnexion), on adopte la langue enregistrée sur le compte.
//   Une seule lecture par chargement de page ; toute erreur est ignorée (confort, jamais
//   bloquant). Les langues retirées (es, ar) retombent sur le français.
//
'use client';

import { useEffect } from 'react';
import { api } from '../lib/api-client';
import { changeAppLanguage } from '../lib/i18n';
import { LANG_USER_SET_KEY, normalizeLang, readStoredLang } from '../lib/languages';

let synced = false;

export function useLanguageSync() {
  useEffect(() => {
    if (synced) return;
    synced = true;
    api
      .getMemberPreferences()
      .then(async (prefs) => {
        const server = normalizeLang(prefs?.language);
        const local = readStoredLang();
        if (server === local) return;

        let userSet = false;
        try {
          userSet = localStorage.getItem(LANG_USER_SET_KEY) === '1';
        } catch {
          /* ignoré */
        }

        if (userSet) {
          await api.updateMemberPreferences({ language: local });
          try {
            localStorage.removeItem(LANG_USER_SET_KEY);
          } catch {
            /* ignoré */
          }
        } else {
          await changeAppLanguage(server);
        }
      })
      .catch(() => {
        synced = false;
      });
  }, []);
}
