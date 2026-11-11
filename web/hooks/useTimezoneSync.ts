// web/hooks/useTimezoneSync.ts
//
// v1.0 — 🆕 NOUVEAU : envoie en silence au backend le fuseau horaire détecté par
//   l'appareil du membre (PATCH /users/me/timezone) afin que les emails
//   (convocations…) lui soient présentés à son heure locale — « 12h58 à Paris
//   = 11h58 à Conakry ». N'envoie que si le fuseau a changé depuis la dernière
//   synchronisation réussie POUR CE COMPTE (clé localStorage par identifiant
//   utilisateur, lu dans le JWT : deux comptes sur un même navigateur sont
//   synchronisés chacun) ; toute erreur est ignorée (confort, jamais bloquant).
//
'use client';

import { useEffect } from 'react';
import { http } from '../lib/http';
import { getAccessToken } from '../lib/auth-store';
import { getBrowserTimeZone } from '../lib/datetime';

const STORAGE_PREFIX = 'assoc_tz_synced_v1:';

/** Identifiant utilisateur (claim `sub`) lu dans le JWT, sans vérification de signature. */
function getUserIdFromToken(): string | null {
  try {
    const token = getAccessToken();
    if (!token) return null;
    const payloadBase64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(payloadBase64)) as { sub?: string };
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

export function useTimezoneSync(): void {
  useEffect(() => {
    const tz = getBrowserTimeZone();
    const userId = getUserIdFromToken();
    if (!tz || !userId) return;

    const storageKey = `${STORAGE_PREFIX}${userId}`;

    try {
      if (window.localStorage.getItem(storageKey) === tz) return;
    } catch {
      // localStorage indisponible : on tente quand même la synchronisation
    }

    let cancelled = false;
    http<{ timezone: string }, { timezone: string }>('/users/me/timezone', {
      method: 'PATCH',
      body: { timezone: tz },
    })
      .then(() => {
        if (cancelled) return;
        try {
          window.localStorage.setItem(storageKey, tz);
        } catch {
          /* ignoré */
        }
      })
      .catch(() => {
        /* silencieux : réessayé au prochain chargement */
      });

    return () => {
      cancelled = true;
    };
  }, []);
}
