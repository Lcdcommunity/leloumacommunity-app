// web/lib/form-lists-api.ts
//
// v1.0 — 🆕 NOUVEAU : listes déroulantes des formulaires, gérées par chaque association (module backend `form-lists`).
//   GET /form-lists (connecté) · GET /public/form-lists?domain=&code= (public, pays) ·
//   GET /super-admin/form-lists · PUT /super-admin/form-lists/:code ·
//   POST /super-admin/form-lists/:code/replace  (les trois dernières : SUPER_ADMIN).
//
import { getAccessToken } from './auth-store';
import { http } from './http';

export type FormListCode = 'originCommune' | 'originVillage' | 'associationRole' | 'profession' | 'country';

export interface FormListItem {
  value: string;
  /** Villages : commune de rattachement. */
  parent?: string;
  /** Pays : indicatif téléphonique. */
  dial?: string;
  /** Pays : devise proposée pour une antenne. */
  currency?: string;
}

export interface FormList {
  code: FormListCode;
  items: FormListItem[];
  label: string | null;
  allowOther: boolean;
  customized: boolean;
}

export type FormLists = Record<FormListCode, FormList>;

export interface FormListUsage {
  value: string;
  count: number;
  inList: boolean;
  parent?: string;
}

export interface FormListsOverview {
  lists: FormLists;
  usage: Record<FormListCode, FormListUsage[]>;
  /** Renvoyé après un renommage : nombre de fiches mises à jour. */
  updated?: number;
}

const CACHE_MS = 60_000;
let cache: { key: string; at: number; lists: FormLists } | null = null;
let pending: { key: string; request: Promise<FormLists> } | null = null;

/** Le cache est lié à la session : un changement de compte ne réutilise jamais les listes d'une autre association. */
const sessionKey = () => getAccessToken() ?? '';

export function peekFormLists(): FormLists | null {
  if (!cache || cache.key !== sessionKey() || Date.now() - cache.at > CACHE_MS) return null;
  return cache.lists;
}

export function invalidateFormLists(): void {
  cache = null;
  pending = null;
}

export function loadFormLists(): Promise<FormLists> {
  const hit = peekFormLists();
  if (hit) return Promise.resolve(hit);
  const key = sessionKey();
  if (pending && pending.key === key) return pending.request;
  const request = http<{ lists: FormLists }>('/form-lists')
    .then(({ lists }) => {
      cache = { key: sessionKey(), at: Date.now(), lists };
      return lists;
    })
    .finally(() => {
      if (pending?.request === request) pending = null;
    });
  pending = { key, request };
  return request;
}

export const formListsPublicApi = {
  load: (domain?: string, code?: string) => {
    const params = new URLSearchParams();
    if (domain) params.append('domain', domain.toLowerCase().replace(/^www\./, '').trim());
    if (code) params.append('code', code);
    return http<{ lists: Pick<FormLists, 'country'> }>(`/public/form-lists?${params.toString()}`, { auth: false });
  },
};

export const formListsAdminApi = {
  overview: () => http<FormListsOverview>('/super-admin/form-lists'),
  save: (code: FormListCode, body: { items: FormListItem[]; label: string | null; allowOther: boolean }) =>
    http<FormListsOverview>(`/super-admin/form-lists/${code}`, { method: 'PUT', body }),
  replace: (code: FormListCode, body: { from: string; to: string; parent?: string }) =>
    http<FormListsOverview>(`/super-admin/form-lists/${code}/replace`, { method: 'POST', body }),
};
