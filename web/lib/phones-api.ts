// web/lib/phones-api.ts
//
// v1.0 — 🆕 Numéros partagés et ajout des indicatifs.
//
import { http } from './http';

export interface PhoneAccount {
  id: string;
  name: string;
  role: 'SYSTEM_ADMIN' | 'SUPER_ADMIN' | 'ANTENNA_ADMIN' | 'MEMBER';
  email: string | null;
}

export interface PhoneAudit {
  total: number;
  toFormat: Array<PhoneAccount & { before: string; after: string }>;
  unknown: Array<PhoneAccount & { phone: string }>;
  duplicates: Array<{ phone: string; accounts: PhoneAccount[] }>;
}

export const phonesApi = {
  me: () => http<{ shared: boolean }>('/accounts/phones/me'),
  report: () => http<PhoneAudit>('/accounts/phones'),
  format: () => http<{ updated: number }>('/accounts/phones/format', { method: 'POST' }),
};
