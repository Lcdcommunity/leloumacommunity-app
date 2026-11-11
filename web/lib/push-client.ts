// web/lib/push-client.ts
//
// v1.0 — 🆕 NOUVEAU : logique unique des notifications push côté navigateur
//   (avant : copiée dans 3 pages « Paramètres », sans le Grand Chef).
//   • La clé VAPID est lue auprès du serveur (GET /member/push-subscription/public-key)
//     — NEXT_PUBLIC_VAPID_KEY n'est plus qu'un repli : une clé différente entre
//     Vercel et le serveur rendait toutes les push muettes.
//   • Un abonnement existant fait avec une AUTRE clé est supprimé puis recréé
//     (sinon pushManager.subscribe() échoue avec InvalidStateError).
//   • ensurePushSubscription() est idempotent : il (ré)enregistre l'abonnement
//     auprès de l'API (upsert), ce qui renouvelle aussi les abonnements expirés.
//
import { http } from './http';

export type PushStatus = 'subscribed' | 'unsupported' | 'denied' | 'no-key' | 'error';

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const output = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; ++i) output[i] = rawData.charCodeAt(i);
  return output;
}

function sameKey(current: ArrayBuffer | null | undefined, expected: Uint8Array): boolean {
  if (!current) return false;
  const a = new Uint8Array(current);
  if (a.length !== expected.length) return false;
  return a.every((v, i) => v === expected[i]);
}

/** Clé publique VAPID : serveur d'abord (source de vérité), variable d'environnement en repli. */
export async function fetchVapidPublicKey(): Promise<string | null> {
  try {
    const res = await http<{ publicKey: string | null }>('/member/push-subscription/public-key');
    if (res?.publicKey) return res.publicKey;
  } catch {
    // serveur injoignable : on tente le repli
  }
  return process.env.NEXT_PUBLIC_VAPID_KEY || null;
}

/**
 * Abonne (ou réabonne) cet appareil et l'enregistre auprès de l'API.
 * `prompt: false` = ne jamais ouvrir la fenêtre d'autorisation (usage silencieux).
 */
export async function ensurePushSubscription(opts: { prompt: boolean }): Promise<PushStatus> {
  if (!isPushSupported()) return 'unsupported';

  try {
    let permission = Notification.permission;
    if (permission === 'default' && opts.prompt) permission = await Notification.requestPermission();
    if (permission !== 'granted') return 'denied';

    const publicKey = await fetchVapidPublicKey();
    if (!publicKey) return 'no-key';
    const keyBytes = urlBase64ToUint8Array(publicKey);

    const registration = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;

    let subscription = await registration.pushManager.getSubscription();
    if (subscription && !sameKey(subscription.options?.applicationServerKey, keyBytes)) {
      await subscription.unsubscribe(); // abonnement fait avec une autre clé : inutilisable
      subscription = null;
    }
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes,
      });
    }

    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return 'error';

    await http('/member/push-subscription', {
      method: 'POST',
      body: {
        endpoint: json.endpoint,
        expirationTime: json.expirationTime ?? null,
        keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      },
    });
    return 'subscribed';
  } catch (error) {
    console.error('Erreur Push:', error);
    return 'error';
  }
}

/** Désabonne cet appareil (navigateur + serveur). */
export async function removePushSubscription(): Promise<boolean> {
  if (!isPushSupported()) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/sw.js');
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) {
      const endpoint = subscription.endpoint;
      await subscription.unsubscribe();
      await http('/member/push-subscription', { method: 'DELETE', body: { endpoint } }).catch(() => undefined);
    }
    return true;
  } catch (error) {
    console.error('Erreur désabonnement push:', error);
    return false;
  }
}

/** true si cet appareil est actuellement abonné. */
export async function hasPushSubscription(): Promise<boolean> {
  if (!isPushSupported()) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration('/sw.js');
    return !!(await registration?.pushManager.getSubscription());
  } catch {
    return false;
  }
}

/** Envoie une notification de test à l'utilisateur connecté. */
export function sendTestPush(): Promise<{ pushSent: boolean; message: string }> {
  return http<{ pushSent: boolean; message: string }>('/notifications/test-push', { method: 'POST' });
}
