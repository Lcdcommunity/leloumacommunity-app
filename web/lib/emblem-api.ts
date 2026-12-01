// web/lib/emblem-api.ts
//
// v1.0 — 🆕 NOUVEAU : emblème (drapeau) choisi par chaque association (module backend `emblem`).
//   GET /emblem (connecté) · GET et PUT /super-admin/emblem (SUPER_ADMIN).
//   Le dernier emblème connu est gardé par association : le menu mobile ne « clignote » pas à chaque page.
//
import { getAccessToken } from './auth-store';
import { http } from './http';

export type EmblemMode = 'FLAG' | 'COLORS' | 'IMAGE' | 'NONE';
export type StripeDirection = 'VERTICAL' | 'HORIZONTAL';

export interface FlagDesign {
  direction: StripeDirection;
  stripes: { color: string; weight: number }[];
  hoist?: { color: string; ratio: number };
  symbol?: { shape: 'STAR' | 'DISC' | 'PENTAGRAM'; color: string; x: number; y: number; size: number };
}

export interface Emblem {
  mode: EmblemMode;
  label: string | null;
  countryCode: string | null;
  emoji: string | null;
  design: FlagDesign | null;
  imageUrl: string | null;
}

export interface EmblemConfig {
  mode: EmblemMode;
  countryCode?: string;
  colors?: string[];
  direction?: StripeDirection;
  imageFileId?: string;
}

export interface CatalogFlag {
  code: string;
  name: string;
  emoji: string;
  design: FlagDesign;
}

export interface EmblemSettings {
  config: EmblemConfig;
  emblem: Emblem;
  catalog: CatalogFlag[];
}

const CACHE_MS = 5 * 60_000;
const STORE_PREFIX = 'assoc_emblem_v1:';

let current: { key: string; at: number; emblem: Emblem | null } | null = null;
let pending: { key: string; request: Promise<void> } | null = null;
const listeners = new Set<() => void>();

/** Association de la session (lue dans le jeton) : le cache d'une association n'est jamais montré à une autre. */
function sessionKey(): string {
  const token = getAccessToken();
  if (!token) return '';
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(window.atob(part)) as { associationId?: unknown; sub?: unknown };
    return String(payload.associationId || payload.sub || '');
  } catch {
    return '';
  }
}

function readStored(key: string): Emblem | null {
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(STORE_PREFIX + key);
    const value = raw ? (JSON.parse(raw) as Emblem) : null;
    return value && typeof value.mode === 'string' ? value : null;
  } catch {
    return null;
  }
}

function entry() {
  const key = sessionKey();
  if (!current || current.key !== key) current = { key, at: 0, emblem: readStored(key) };
  return current;
}

/** Instantané stable (même objet tant que rien ne change), pour useSyncExternalStore. */
export function peekEmblem(): Emblem | null {
  return entry().emblem;
}

export function subscribeEmblem(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish(key: string, emblem: Emblem): void {
  current = { key, at: Date.now(), emblem };
  try {
    window.localStorage.setItem(STORE_PREFIX + key, JSON.stringify(emblem));
  } catch {
    // Stockage indisponible : le cache mémoire suffit.
  }
  listeners.forEach((listener) => listener());
}

export function loadEmblem(): Promise<void> {
  const hit = entry();
  if (!hit.key || Date.now() - hit.at < CACHE_MS) return Promise.resolve();
  if (pending && pending.key === hit.key) return pending.request;
  const request = http<{ emblem: Emblem }>('/emblem')
    .then(({ emblem }) => publish(hit.key, emblem))
    // Échec : on garde le dernier emblème connu, l'écran n'est jamais bloqué.
    .catch(() => undefined)
    .finally(() => {
      if (pending?.request === request) pending = null;
    });
  pending = { key: hit.key, request };
  return request;
}

export const emblemAdminApi = {
  settings: () => http<EmblemSettings>('/super-admin/emblem'),
  save: (config: EmblemConfig) =>
    http<EmblemSettings, EmblemConfig>('/super-admin/emblem', { method: 'PUT', body: config }).then((settings) => {
      publish(sessionKey(), settings.emblem);
      return settings;
    }),
};
