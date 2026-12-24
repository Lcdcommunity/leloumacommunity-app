// web/lib/pending-reminder-api.ts
// v1.0 — 🆕 NOUVEAU : client du module backend `pending-accounts` (rappel e-mail des comptes à valider).
import { http } from './http';

export interface PendingReminderSettings {
  enabled: boolean;
  delayDays: number;
  repeatDays: number;
}

export interface PendingReminderView {
  settings: PendingReminderSettings;
  smtpConfigured: boolean;
}

export interface PendingAccountsStats {
  pending: number;
  overdue: number;
  approvedThisMonth: number;
  delayDays: number;
}

export const pendingReminderApi = {
  stats: () => http<PendingAccountsStats>('/pending-accounts-reminder/stats'),
  load: () => http<PendingReminderView>('/pending-accounts-reminder'),
  save: (body: PendingReminderSettings) =>
    http<PendingReminderView>('/pending-accounts-reminder', { method: 'PUT', body }),
  test: () => http<{ sent: boolean; to?: string; reason: string | null }>('/pending-accounts-reminder/test', { method: 'POST' }),
};
