// web/public/sw.js
//
// v2.1 — 🔗 CLIC VERS LE DOMAINE DE L'ASSOCIATION : si le lien de la notification (`data.url`, absolu pour les relances de
//   retard) pointe vers un AUTRE domaine que celui du service worker, on ouvre une nouvelle fenêtre vers ce domaine
//   (une fenêtre existante ne peut pas naviguer d'une origine à l'autre). Comportement inchangé pour les liens du même site.
//
// v2.0 — 🔥 CORRIGÉ (notifications push) :
//   • Le clic ouvre le lien fourni par le serveur (`data.url`, adapté au rôle et au
//     type de notification) ; avant, si l'appli était déjà ouverte, la fenêtre était
//     seulement mise au premier plan SANS aller à la bonne page, et les liens de
//     repli (/member/projets, types « CONTRIBUTION »/« PROJECT ») n'existaient pas.
//   • Plus d'icône par défaut inexistante (/icon-192x192.png) : si le serveur ne
//     fournit pas d'icône, le navigateur affiche la sienne.
//   • Charge utile illisible (non JSON) : affichée telle quelle au lieu de planter.
//   • pushsubscriptionchange : le fetch vers /api/member/push-subscription n'avait
//     aucun jeton d'authentification (toujours refusé) — le service worker se
//     contente de se réabonner ; l'appli rattache le nouvel abonnement au compte à
//     sa prochaine ouverture (hooks/usePushAutoSync.ts).
//

// 1. ÉVÉNEMENTS DE CYCLE DE VIE (Installation & Activation immédiates)
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(clients.claim());
});

// 2. RÉCEPTION DES NOTIFICATIONS PUSH
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let data;
  try {
    data = event.data.json();
  } catch {
    data = { title: 'Notification', body: event.data.text() };
  }

  // Compatibilité avec les deux formats de payload (direct ou encapsulé dans 'notification')
  const notification = data.notification || data;

  const options = {
    body: notification.body || 'Nouvelle notification',
    vibrate: notification.vibrate || [100, 50, 100],
    tag: notification.tag || 'default',
    requireInteraction: notification.requireInteraction || false,
    actions: notification.actions || [],
    data: notification.data || { url: data.url || '/' },
  };
  if (notification.icon) options.icon = notification.icon;
  if (notification.badge) options.badge = notification.badge;

  const title = notification.title || data.title || 'Notification';

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      // Les onglets ouverts relisent leurs badges sans attendre.
      clients.matchAll({ type: 'window', includeUncontrolled: true }).then((tabs) => {
        tabs.forEach((tab) => tab.postMessage({ type: 'push-received' }));
      }),
    ]),
  );
});

// 3. GESTION DU CLIC SUR LA NOTIFICATION
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const notificationData = event.notification.data || {};
  const target = new URL(notificationData.url || '/member/notifications', self.location.origin).href;

  const sameOrigin = new URL(target).origin === self.location.origin;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      if (!sameOrigin) {
        return clients.openWindow ? clients.openWindow(target) : undefined;
      }
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          await client.focus();
          if ('navigate' in client && client.url !== target) {
            try {
              await client.navigate(target);
            } catch {
              // navigation refusée : la fenêtre reste simplement au premier plan
            }
          }
          return;
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(target);
      }
    })
  );
});

// 4. GESTION DU DÉSABONNEMENT OU EXPIRATION
self.addEventListener('pushsubscriptionchange', (event) => {
  const oldOptions = event.oldSubscription && event.oldSubscription.options;
  if (!oldOptions) return;
  event.waitUntil(
    self.registration.pushManager.subscribe(oldOptions).catch(() => undefined)
  );
});
