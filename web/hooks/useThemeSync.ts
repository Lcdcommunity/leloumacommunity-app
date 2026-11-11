// web/hooks/useThemeSync.ts
//
// v1.0 — 🆕 NOUVEAU : applique au chargement le thème (Clair / Auto / Sombre) enregistré
//   dans les préférences du compte. Avant, le choix n'était mémorisé que dans le
//   navigateur (localStorage) : sur un nouvel appareil ou après une reconnexion, le
//   thème retombait sur « Auto ». Une seule lecture par chargement de page ; toute
//   erreur est ignorée (confort, jamais bloquant).
//
'use client';

import { useEffect } from 'react';
import { useTheme } from 'next-themes';
import { api } from '../lib/api-client';

const VALID = ['light', 'dark', 'system'];
let synced = false;

export function useThemeSync() {
  const { setTheme } = useTheme();

  useEffect(() => {
    if (synced) return;
    synced = true;
    api
      .getMemberPreferences()
      .then((prefs) => {
        const saved = prefs?.theme;
        if (typeof saved === 'string' && VALID.includes(saved)) setTheme(saved);
      })
      .catch(() => {
        synced = false;
      });
  }, [setTheme]);
}
