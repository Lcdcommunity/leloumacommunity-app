// web/lib/late-reminders-api.ts
//
// v1.1 — 🧪 AJOUT : lateRemindersAdminApi.test() → POST /late-reminders/test (relance de test sur mes appareils).
//
// v1.0 — 🆕 NOUVEAU : client des routes du module backend `late-reminders` (relances de cotisation en retard).
//   Chaque route existe côté API : GET /late-reminders/my-banner (MEMBER) · GET /late-reminders/admin ·
//   PUT /late-reminders/settings · POST /late-reminders/candidates · POST /late-reminders/send (SUPER_ADMIN).
//
import { http } from './http';

export interface LateBanner {
  show: boolean;
  title?: string;
  body?: string;
  paymentMethod?: string;
  paymentPhone?: string | null;
  lateMonths?: number;
}

export interface LateSettings {
  enabled: boolean;
  intervalDays: number;
  minLateMonths: number;
  push: boolean;
  banner: boolean;
  title: string;
  message: string;
  paymentMethod: string;
  paymentPhone: string;
}

export interface LateAdminView {
  settings: LateSettings;
  association: { name: string; domainName: string | null };
  clickUrl: string;
  preview: { title: string; body: string };
  antennas: Array<{ id: string; name: string }>;
  pushConfigured: boolean;
}

export interface LateCandidate {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  antennaId: string | null;
  antennaName: string | null;
  lateMonths: number;
  deviceCount: number;
  lastReminderAt: string | null;
  recentlyReminded: boolean;
}

export interface LateCandidates {
  total: number;
  matching: number;
  items: LateCandidate[];
  truncated: boolean;
  stats: { withDevice: number; recentlyReminded: number };
  minLateMonths: number;
}

export interface LateFilters {
  antennaIds?: string[];
  q?: string;
}

export interface LateSendBody extends LateFilters {
  userIds?: string[];
  onlyNotReminded?: boolean;
  title?: string;
  message?: string;
}

export interface LateSendResult {
  targeted: number;
  notified: number;
  pushDelivered: number;
  noDevice: number;
  pushFailed: number;
  skippedRecent: number;
}

export interface LateTestResult {
  devices: number;
  delivered: number;
  failed: number;
}

export const lateRemindersMemberApi = {
  banner: () => http<LateBanner>('/late-reminders/my-banner'),
};

export const lateRemindersAdminApi = {
  load: () => http<LateAdminView>('/late-reminders/admin'),
  saveSettings: (body: Partial<LateSettings>) => http<LateAdminView>('/late-reminders/settings', { method: 'PUT', body }),
  candidates: (body: LateFilters) => http<LateCandidates>('/late-reminders/candidates', { method: 'POST', body }),
  test: () => http<LateTestResult>('/late-reminders/test', { method: 'POST' }),
  send: (body: LateSendBody) => http<LateSendResult>('/late-reminders/send', { method: 'POST', body }),
};
