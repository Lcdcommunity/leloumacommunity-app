// web/hooks/usePushAutoSync.ts
//
// v1.0 — 🆕 NOUVEAU : maintient l'abonnement push en bon état, en silence, à
//   chaque ouverture de l'appli (monté dans AppShell) :
//   • si ce navigateur est déjà abonné → ré-enregistre l'abonnement auprès de
//     l'API (renouvelle les abonnements expirés, rattache l'appareil au compte
//     actuellement connecté, et recrée l'abonnement si la clé VAPID du serveur
//     a changé) ;
//   • si l'utilisateur a activé les push (préférence) et que l'autorisation est
//     déjà accordée mais que l'abonnement a disparu → se réabonne sans rien demander.
//   Jamais de fenêtre d'autorisation ici : elle n'apparaît que depuis « Paramètres ».
//   Une seule synchronisation par compte et par chargement de page.
//
'use client';

import { useEffect } from 'react';
import { api } from '../lib/api-client';
import { getAccessToken } from '../lib/auth-store';
import { ensurePushSubscription, hasPushSubscription, isPushSupported } from '../lib/push-client';

let lastSyncedToken: string | null = null;

export function usePushAutoSync(): void {
  useEffect(() => {
    if (!isPushSupported() || Notification.permission !== 'granted') return;
    const token = getAccessToken();
    if (!token || token === lastSyncedToken) return;
    lastSyncedToken = token;

    let cancelled = false;
    (async () => {
      try {
        if (await hasPushSubscription()) {
          if (!cancelled) await ensurePushSubscription({ prompt: false });
          return;
        }
        const prefs = await api.getMemberPreferences().catch(() => null);
        if (!cancelled && prefs?.pushNotifications) {
          await ensurePushSubscription({ prompt: false });
        }
      } catch {
        // silencieux : réessayé au prochain chargement
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);
}
