// web/lib/nav-badges.ts
//
// v1.0 — 🆕 NOUVEAU : source UNIQUE des badges (menu latéral, menu mobile, cloche). Aucun rafraîchissement
//   périodique, volontairement : il garderait la base éveillée en permanence (quota Neon). On relit à la
//   navigation, au retour sur l'onglet, après une action de l'utilisateur et à la réception d'une push.
//   Si /nav-badges n'est pas encore déployé, on retombe sur le seul compteur de notifications.
//
import { api } from './api-client';
import { http } from './http';
import { getAccessToken } from './auth-store';
import { pendingSeenUserKey } from './pending-seen';

export type BadgeTone = 'action' | 'info';
export type Badge = { count: number; tone: BadgeTone };
export type NavBadges = { unread: number; items: Record<string, Badge | undefined> };

export const EMPTY_BADGES: NavBadges = { unread: 0, items: {} };
export const DATA_CHANGED_EVENT = 'assoc:data-changed';

/** Lien de menu → compteur renvoyé par le serveur. */
const HREF_KEYS: Record<string, string> = {
  '/super-admin/approvals': 'accounts',
  '/super-admin/contributions': 'contributions',
  '/super-admin/expenses': 'expenses',
  '/super-admin/project-proposals': 'proposals',
  '/super-admin/projects': 'projects',
  '/admin/approvals': 'accounts',
  '/admin/contributions': 'contributions',
  '/admin/project-proposals': 'proposals',
  '/admin/transfers': 'transfers',
  '/member/events': 'events',
  '/member/project-votes': 'projectVotes',
  '/member/elections': 'elections',
  '/super-admin/elections': 'elections',
  '/system-admin/wallet': 'commissions',
};

export function badgeForHref(data: NavBadges, href: string): Badge | null {
  if (href.endsWith('/notifications')) {
    return data.unread > 0 ? { count: data.unread, tone: 'action' } : null;
  }
  const key = HREF_KEYS[href];
  return (key && data.items[key]) || null;
}

/** Nombre total d'éléments à traiter + notifications non lues (les « pour information » ne comptent pas). */
export function totalAttention(data: NavBadges): number {
  return Object.values(data.items).reduce((sum, b) => sum + (b?.tone === 'action' ? b.count : 0), data.unread);
}

const MIN_INTERVAL_MS = 30_000;

let snapshot: NavBadges = EMPTY_BADGES;
let owner = '';
let lastFetch = 0;
let inFlight: Promise<void> | null = null;
let again = false;
const listeners = new Set<() => void>();

export const getSnapshot = (): NavBadges => snapshot;
export const getServerSnapshot = (): NavBadges => EMPTY_BADGES;

function publish(next: NavBadges): void {
  snapshot = next;
  listeners.forEach((l) => l());
  // Pastille sur l'icône de l'application installée (PWA), quand l'appareil le permet.
  const nav = navigator as Navigator & {
    setAppBadge?: (n: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  const total = totalAttention(next);
  void (total > 0 ? nav.setAppBadge?.(total) : nav.clearAppBadge?.())?.catch(() => undefined);
}

async function load(): Promise<NavBadges> {
  try {
    const data = await http<NavBadges>('/nav-badges');
    return { unread: data?.unread ?? 0, items: data?.items ?? {} };
  } catch {
    const res = await api.listMyNotifications();
    const list = Array.isArray(res) ? res : res?.items ?? [];
    return { unread: list.filter((n: { isRead: boolean }) => !n.isRead).length, items: {} };
  }
}

/** `force` = après une action : on relit sans attendre le délai minimal. */
export function refreshNavBadges(force = false): void {
  if (typeof window === 'undefined' || !getAccessToken()) return;

  const user = pendingSeenUserKey();
  if (user !== owner) {
    owner = user;
    lastFetch = 0;
    publish(EMPTY_BADGES); // jamais les compteurs du compte précédent
    force = true;
  }
  if (inFlight) {
    if (force) again = true;
    return;
  }
  if (!force && Date.now() - lastFetch < MIN_INTERVAL_MS) return;

  lastFetch = Date.now();
  inFlight = load()
    .then((data) => {
      if (owner === user) publish(data);
    })
    .catch(() => undefined)
    .finally(() => {
      inFlight = null;
      if (again) {
        again = false;
        refreshNavBadges(true);
      }
    });
}

let detach: (() => void) | null = null;
let timer: number | undefined;

function attach(): () => void {
  const onVisible = () => {
    if (document.visibilityState === 'visible') refreshNavBadges();
  };
  const onChanged = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => refreshNavBadges(true), 500);
  };
  const onMessage = (event: MessageEvent) => {
    if ((event.data as { type?: string } | null)?.type === 'push-received') onChanged();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', onVisible);
  window.addEventListener(DATA_CHANGED_EVENT, onChanged);
  navigator.serviceWorker?.addEventListener('message', onMessage);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', onVisible);
    window.removeEventListener(DATA_CHANGED_EVENT, onChanged);
    navigator.serviceWorker?.removeEventListener('message', onMessage);
  };
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!detach) detach = attach();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && detach) {
      detach();
      detach = null;
    }
  };
}
