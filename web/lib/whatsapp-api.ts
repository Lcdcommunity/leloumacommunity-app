// web/lib/whatsapp-api.ts
//
// v1.0 — 🆕 WhatsApp (mot de passe oublié, vérification du numéro) et visibilité des résultats de vote.
//
import { http } from './http';

export interface WhatsappStatus {
  enabled: boolean;
  number: string | null;
}

export interface MyPhoneStatus {
  enabled: boolean;
  hasPhone: boolean;
  verified: boolean;
  url: string | null;
}

export const whatsappApi = {
  status: () => http<WhatsappStatus>('/public/whatsapp', { auth: false }),
  me: () => http<MyPhoneStatus>('/whatsapp/me'),
};

export type VoteScope = 'elections' | 'projects';
export type ResultsMode = 'LIVE' | 'AFTER_CLOSE' | 'AFTER_ANNOUNCE';

export const voteSettingsApi = {
  get: (scope: VoteScope) => http<{ mode: ResultsMode }>(`/super-admin/vote-settings/${scope}`),
  set: (scope: VoteScope, mode: ResultsMode) =>
    http<{ mode: ResultsMode }, { mode: ResultsMode }>(`/super-admin/vote-settings/${scope}`, { method: 'PUT', body: { mode } }),
};
