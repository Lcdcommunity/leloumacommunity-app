// web/lib/contract-api.ts
//
// v1.0 — 🆕 NOUVEAU : types + appels API du contrat Grand Chef ⇄ association (achat / location).
//   Fichier isolé (api-client.ts n'est pas modifié). Les appels publics (signature) n'envoient aucun jeton
//   de connexion : le lien personnel + le code reçu par e-mail font foi.
//
import { http } from './http';
import { env } from './env';
import { getAccessToken } from './auth-store';

export type ContractType = 'PURCHASE' | 'RENTAL';
export type ContractStatus = 'PENDING_SIGNATURE' | 'SIGNED' | 'CANCELLED';
export type BillingPeriod = 'ONE_TIME' | 'MONTHLY' | 'QUARTERLY' | 'SEMIANNUAL' | 'ANNUAL';
export type TaxMode = 'EXCLUDING_TAX' | 'INCLUDING_TAX' | 'NOT_SUBJECT';

/** État du formulaire (tout en chaînes pour les champs de saisie). */
export interface ContractForm {
  enabled: boolean;
  type: ContractType;
  amount: string;
  currency: string;
  billingPeriod: BillingPeriod;
  durationMonths: string;
  startDate: string;
  autoRenew: boolean;
  noticeDays: string;
  depositAmount: string;
  paymentTermDays: string;
  paymentMethod: string;
  taxMode: TaxMode;
  latePenaltyPercent: string;
  commissionPercent: string;
  supportMonths: string;
  maintenanceAmount: string;
  signatureDeadlineDays: string;
  specialConditions: string;
  clientLegalForm: string;
  clientRepresentativeTitle: string;
}

export function defaultContractForm(): ContractForm {
  return {
    enabled: true,
    type: 'RENTAL',
    amount: '',
    currency: 'EUR',
    billingPeriod: 'MONTHLY',
    durationMonths: '12',
    startDate: new Date().toISOString().slice(0, 10),
    autoRenew: true,
    noticeDays: '30',
    depositAmount: '',
    paymentTermDays: '30',
    paymentMethod: '',
    taxMode: 'INCLUDING_TAX',
    latePenaltyPercent: '10',
    commissionPercent: '',
    supportMonths: '12',
    maintenanceAmount: '',
    signatureDeadlineDays: '15',
    specialConditions: '',
    clientLegalForm: 'Association',
    clientRepresentativeTitle: 'Président(e)',
  };
}

/** Convertit le formulaire en charge utile API (champs vides ignorés ; le serveur revalide tout). */
export function toContractPayload(f: ContractForm): Record<string, unknown> {
  const num = (v: string) => (v.trim() === '' ? undefined : Number(v.replace(/\s/g, '').replace(',', '.')));
  const base: Record<string, unknown> = {
    type: f.type,
    amount: num(f.amount),
    currency: f.currency,
    startDate: f.startDate || undefined,
    depositAmount: num(f.depositAmount),
    paymentTermDays: num(f.paymentTermDays),
    paymentMethod: f.paymentMethod.trim() || undefined,
    taxMode: f.taxMode,
    latePenaltyPercent: num(f.latePenaltyPercent),
    commissionPercent: num(f.commissionPercent),
    signatureDeadlineDays: num(f.signatureDeadlineDays),
    specialConditions: f.specialConditions.trim() || undefined,
    clientLegalForm: f.clientLegalForm.trim() || undefined,
    clientRepresentativeTitle: f.clientRepresentativeTitle.trim() || undefined,
  };
  if (f.type === 'RENTAL') {
    base.billingPeriod = f.billingPeriod;
    base.durationMonths = num(f.durationMonths);
    base.autoRenew = f.autoRenew;
    base.noticeDays = num(f.noticeDays);
  } else {
    base.supportMonths = num(f.supportMonths);
    base.maintenanceAmount = num(f.maintenanceAmount);
  }
  return base;
}

// ───────── Document ─────────
export type ContractBlock =
  | { kind: 'p'; text: string }
  | { kind: 'li'; items: string[] }
  | { kind: 'kv'; rows: Array<[string, string]> }
  | { kind: 'table'; head: string[]; rows: string[][] };

export interface ContractParty {
  name: string;
  legalForm?: string | null;
  registrationNumber?: string | null;
  address?: string | null;
  representativeName?: string | null;
  representativeTitle?: string | null;
  email?: string | null;
  phone?: string | null;
}

export interface ContractDocument {
  reference: string;
  title: string;
  subtitle: string;
  templateVersion: string;
  issuedAt: string;
  provider: ContractParty;
  client: ContractParty;
  preamble: string[];
  articles: Array<{ key: string; number: number; title: string; blocks: ContractBlock[] }>;
  annexes: Array<{ key: string; number: number; title: string; blocks: ContractBlock[] }>;
  signatureNotice: string;
}

export interface SummaryRow { label: string; value: string }

export interface PublicContractView {
  reference: string;
  status: ContractStatus;
  associationName: string;
  maskedEmail: string;
  signatoryName?: string;
  document: ContractDocument | null;
  summary: SummaryRow[];
  documentHash: string;
  deadlineDays?: number;
  signedAt?: string | null;
  signedName?: string | null;
  canSign?: boolean;
}

export interface AdminContract {
  id: string;
  reference: string;
  associationId: string;
  associationName: string;
  type: ContractType;
  status: ContractStatus;
  amount: number;
  currency: string;
  billingPeriod: BillingPeriod;
  durationMonths: number | null;
  startDate: string;
  autoRenew: boolean;
  noticeDays: number;
  signatoryName: string;
  signatoryEmail: string;
  sentAt: string | null;
  sendCount: number;
  signedAt: string | null;
  signedName: string | null;
  signedIp: string | null;
  documentHash: string;
  cancelledAt: string | null;
  createdAt: string;
  summary: SummaryRow[];
}

// ───────── Public (signature) ─────────
export const publicContractApi = {
  get: (token: string) => http<PublicContractView>(`/public/contracts/${encodeURIComponent(token)}`, { auth: false }),
  requestCode: (token: string) =>
    http<{ sent: boolean; maskedEmail: string; expiresInSeconds: number; resendAfterSeconds: number }>(
      `/public/contracts/${encodeURIComponent(token)}/code`, { method: 'POST', auth: false, body: {} },
    ),
  sign: (token: string, body: { code: string; signerName: string; accepted: boolean }) =>
    http<{ signed: boolean; reference: string; signedAt: string; documentHash: string }>(
      `/public/contracts/${encodeURIComponent(token)}/sign`, { method: 'POST', auth: false, body },
    ),
  pdfUrl: (token: string) => `${env.apiUrl}/public/contracts/${encodeURIComponent(token)}/pdf`,
};

// ───────── Console Grand Chef ─────────
export const adminContractApi = {
  list: (associationId: string) => http<AdminContract[]>(`/system-admin/associations/${associationId}/contracts`),
  create: (associationId: string, payload: Record<string, unknown>) =>
    http<{ message: string; contract: AdminContract; emailSent: boolean }>(
      `/system-admin/associations/${associationId}/contracts`, { method: 'POST', body: payload },
    ),
  resend: (contractId: string) =>
    http<{ message: string }>(`/system-admin/contracts/${contractId}/resend`, { method: 'POST', body: {} }),
  cancel: (contractId: string) =>
    http<{ message: string }>(`/system-admin/contracts/${contractId}/cancel`, { method: 'POST', body: {} }),
  preview: (body: { client: Record<string, unknown>; contract: Record<string, unknown> }) =>
    http<{ document: ContractDocument; summary: SummaryRow[]; documentHash: string }>(
      '/system-admin/contracts/preview', { method: 'POST', body },
    ),
  /** Télécharge le PDF (route protégée : jeton de connexion envoyé en en-tête). */
  async downloadPdf(contractId: string, filename: string): Promise<void> {
    const token = getAccessToken();
    const res = await fetch(`${env.apiUrl}/system-admin/contracts/${contractId}/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Téléchargement impossible.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
};
