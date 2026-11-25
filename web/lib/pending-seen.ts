// web/lib/pending-seen.ts
//
// v1.0 — 🆕 NOUVEAU : mémoire « déjà consulté » du bandeau « Actions requises » (PendingActionsAlertBar).
//   Problème corrigé : les cartes (Nouveaux documents, Nouvelles informations, Nouvelles dépenses, Projets à valider…)
//   restaient affichées indéfiniment — aucun mécanisme ne retenait que le membre / l'admin les avait consultées.
//   Principe : pour chaque carte on retient le NOMBRE d'éléments au moment de la consultation (« vu à N »).
//   La carte est masquée tant que son compteur ne dépasse pas N ; elle REVIENT dès qu'un nouvel élément arrive
//   (compteur > N). Si le compteur baisse (éléments traités ou expirés), N baisse avec lui : un élément ultérieur
//   réveille donc toujours la carte. Consultation = clic sur la carte OU visite de la page cible (menu, lien…).
//   Stockage : localStorage, par utilisateur (clé `sub` du JWT) → aucun changement côté serveur ni base de données.
//
import { getAccessToken } from './auth-store';

const PREFIX = 'assoc_pending_seen_v1:';
/** Compteur inconnu au moment de la consultation : sera ramené au compteur réel au prochain affichage du bandeau. */
const UNKNOWN = Number.MAX_SAFE_INTEGER;

interface Store {
  seen: Record<string, number>;
  last: Record<string, number>;
}

/** Page cible de chaque carte (mêmes routes que les `onClick` des 3 tableaux de bord). */
const ROUTES: Array<{ prefix: string; id: string }> = [
  // membre
  { prefix: '/member/contributions/history', id: 'contributions-by-other' },
  { prefix: '/member/events', id: 'events-to-respond' },
  { prefix: '/member/notifications', id: 'communications' },
  { prefix: '/member/expenses', id: 'expenses' },
  { prefix: '/member/documents', id: 'documents' },
  { prefix: '/member/contents', id: 'contents' },
  // admin d'antenne
  { prefix: '/admin/approvals', id: 'approvals' },
  { prefix: '/admin/contributions', id: 'contributions' },
  { prefix: '/admin/project-proposals', id: 'proposals' },
  { prefix: '/admin/transfers', id: 'transfers' },
  // super admin
  { prefix: '/super-admin/approvals', id: 'accounts' },
  { prefix: '/super-admin/expenses', id: 'expenses' },
  { prefix: '/super-admin/projects', id: 'projects' },
];

/** Identifiant de l'utilisateur connecté (claim `sub` du JWT) ; `anon` si indisponible. */
export function pendingSeenUserKey(): string {
  try {
    const token = getAccessToken();
    if (!token) return 'anon';
    const part = token.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
    if (!part) return 'anon';
    const payload = JSON.parse(window.atob(part)) as { sub?: string; userId?: string; id?: string };
    return payload.sub || payload.userId || payload.id || 'anon';
  } catch {
    return 'anon';
  }
}

function read(uid: string): Store {
  try {
    const raw = window.localStorage.getItem(PREFIX + uid);
    if (!raw) return { seen: {}, last: {} };
    const p = JSON.parse(raw) as Partial<Store>;
    return { seen: p.seen && typeof p.seen === 'object' ? p.seen : {}, last: p.last && typeof p.last === 'object' ? p.last : {} };
  } catch {
    return { seen: {}, last: {} };
  }
}

function write(uid: string, s: Store): void {
  try {
    window.localStorage.setItem(PREFIX + uid, JSON.stringify(s));
  } catch {
    /* stockage indisponible (navigation privée…) : le bandeau fonctionne comme avant */
  }
}

/** Enregistre les compteurs affichés et renvoie « vu à N » par carte (N ramené au compteur s'il a baissé). */
export function recordCounts(uid: string, counts: Record<string, number>): Record<string, number> {
  const s = read(uid);
  let changed = false;
  for (const [id, c] of Object.entries(counts)) {
    if (s.last[id] !== c) { s.last[id] = c; changed = true; }
    if (s.seen[id] !== undefined && c < s.seen[id]) { s.seen[id] = c; changed = true; }
  }
  if (changed) write(uid, s);
  return s.seen;
}

/** Marque des cartes comme consultées (compteur courant, ou « inconnu » si le bandeau n'a pas encore été affiché). */
export function markSeen(uid: string, ids: string[]): Record<string, number> {
  const s = read(uid);
  for (const id of ids) s.seen[id] = s.last[id] ?? UNKNOWN;
  write(uid, s);
  return s.seen;
}

/** Cartes dont la page cible est `pathname`. */
export function itemIdsForPath(pathname: string): string[] {
  return ROUTES.filter((r) => pathname === r.prefix || pathname.startsWith(r.prefix + '/')).map((r) => r.id);
}

/** À appeler à chaque changement de page : la visite de la page cible vaut consultation. */
export function markPathSeen(pathname: string): void {
  const ids = itemIdsForPath(pathname);
  if (ids.length === 0) return;
  markSeen(pendingSeenUserKey(), ids);
}
