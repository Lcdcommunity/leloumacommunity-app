// web/lib/prior-months-api.ts
//
// v1.0 — 🆕 Réglage du rattrapage des mois d'avant l'inscription.
//
import { http } from './http';

export interface PriorMonthsSettings {
  enabled: boolean;
  maxMonths: number;
}

export const priorMonthsApi = {
  get: () => http<PriorMonthsSettings>('/prior-months'),
  set: (body: PriorMonthsSettings) =>
    http<PriorMonthsSettings, PriorMonthsSettings>('/super-admin/prior-months', { method: 'PUT', body }),
};
