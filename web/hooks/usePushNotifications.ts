// web/hooks/usePushNotifications.ts
//
// v1.0 — 🆕 NOUVEAU : hook partagé par les pages « Paramètres » (membre, admin,
//   super-admin, Grand Chef) pour activer / désactiver / tester les push.
//   Retourne des messages déjà traduits, prêts à afficher.
//
'use client';

import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ensurePushSubscription,
  hasPushSubscription,
  isPushSupported,
  removePushSubscription,
  sendTestPush,
  type PushStatus,
} from '../lib/push-client';

export type PushResult = { ok: boolean; message: string };

export function usePushNotifications() {
  const { t } = useTranslation();

  const messageFor = useCallback(
    (status: PushStatus): PushResult => {
      switch (status) {
        case 'subscribed':
          return { ok: true, message: t('Notifications push activées !') };
        case 'unsupported':
          return { ok: false, message: t('Notifications push non supportées par ce navigateur.') };
        case 'denied':
          return {
            ok: false,
            message: t("Permission refusée. Autorisez les notifications dans les réglages de votre navigateur, puis réessayez."),
          };
        case 'no-key':
          return { ok: false, message: t("Les notifications push ne sont pas configurées sur le serveur.") };
        default:
          return { ok: false, message: t("Erreur lors de l'activation des notifications push.") };
      }
    },
    [t],
  );

  const enable = useCallback(async (): Promise<PushResult> => {
    return messageFor(await ensurePushSubscription({ prompt: true }));
  }, [messageFor]);

  const disable = useCallback(async (): Promise<PushResult> => {
    const ok = await removePushSubscription();
    return ok
      ? { ok: true, message: t('Notifications push désactivées.') }
      : { ok: false, message: t('Erreur lors de la désactivation des notifications push.') };
  }, [t]);

  const sendTest = useCallback(async (): Promise<PushResult> => {
    try {
      const res = await sendTestPush();
      return res.pushSent
        ? { ok: true, message: t('Notification de test envoyée : elle doit apparaître dans quelques secondes.') }
        : {
            ok: false,
            message: t("Aucune notification push n'a pu être envoyée. Activez d'abord les notifications push sur cet appareil."),
          };
    } catch {
      return { ok: false, message: t("Impossible d'envoyer la notification de test.") };
    }
  }, [t]);

  return { enable, disable, sendTest, isSubscribed: hasPushSubscription, supported: isPushSupported };
}
