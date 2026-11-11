// backend/src/modules/contracts/contract.types.ts
//
// v1.0 — 🆕 NOUVEAU : types partagés du module « contrats » (Grand Chef ⇄ association).
//
import type { ContractBillingPeriod, ContractType, CurrencyCode } from '@prisma/client';

export type TaxMode = 'EXCLUDING_TAX' | 'INCLUDING_TAX' | 'NOT_SUBJECT';

/** Ce que remplit le Grand Chef dans le formulaire (tout est validé / complété par normalizeTerms). */
export interface ContractTermsInput {
  type: ContractType;
  amount: number | string;
  currency?: CurrencyCode;
  billingPeriod?: ContractBillingPeriod;
  durationMonths?: number | string | null;
  startDate?: string | null;
  autoRenew?: boolean;
  noticeDays?: number | string | null;
  /** Achat : acompte à la signature · Location : dépôt de garantie. */
  depositAmount?: number | string | null;
  paymentTermDays?: number | string | null;
  paymentMethod?: string | null;
  taxMode?: TaxMode;
  latePenaltyPercent?: number | string | null;
  /** Commission de plateforme éventuelle (en %), prélevée selon les virements de commission prévus par la Plateforme. */
  commissionPercent?: number | string | null;
  /** Achat : mois de support/maintenance inclus dans le prix. */
  supportMonths?: number | string | null;
  /** Achat : redevance annuelle de maintenance après la période incluse (facultatif). */
  maintenanceAmount?: number | string | null;
  signatureDeadlineDays?: number | string | null;
  specialConditions?: string | null;
  clientLegalForm?: string | null;
  clientRepresentativeTitle?: string | null;
}

/** Conditions normalisées (valeurs sûres, bornées, avec défauts) — c'est ce qui est figé dans le contrat. */
export interface ContractTerms {
  type: ContractType;
  amount: number;
  currency: CurrencyCode;
  billingPeriod: ContractBillingPeriod;
  durationMonths: number | null;
  startDate: string; // ISO yyyy-mm-dd
  autoRenew: boolean;
  noticeDays: number;
  depositAmount: number | null;
  paymentTermDays: number;
  paymentMethod: string;
  taxMode: TaxMode;
  latePenaltyPercent: number;
  commissionPercent: number | null;
  supportMonths: number | null;
  maintenanceAmount: number | null;
  signatureDeadlineDays: number;
  specialConditions: string | null;
  clientLegalForm: string | null;
  clientRepresentativeTitle: string | null;
}

export interface ContractParty {
  name: string;
  legalForm?: string | null;
  registrationNumber?: string | null;
  address?: string | null;
  country?: string | null;
  representativeName?: string | null;
  representativeTitle?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
}

export type ContractBlock =
  | { kind: 'p'; text: string }
  | { kind: 'li'; items: string[] }
  | { kind: 'kv'; rows: Array<[string, string]> }
  | { kind: 'table'; head: string[]; rows: string[][] };

export interface ContractArticle {
  key: string;
  number: number;
  title: string;
  blocks: ContractBlock[];
}

export interface ContractAnnex {
  key: string;
  number: number;
  title: string;
  blocks: ContractBlock[];
}

export interface ContractDocument {
  reference: string;
  title: string;
  subtitle: string;
  templateVersion: string;
  issuedAt: string; // ISO
  provider: ContractParty;
  client: ContractParty;
  preamble: string[];
  articles: ContractArticle[];
  annexes: ContractAnnex[];
  /** Paragraphe affiché au-dessus du bloc de signature. */
  signatureNotice: string;
}

/** Données figées dans AssociationContract.terms (JSON). */
export interface StoredContractTerms {
  input: ContractTerms;
  document: ContractDocument;
}
