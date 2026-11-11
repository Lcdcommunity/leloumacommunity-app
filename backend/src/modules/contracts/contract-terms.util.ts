// backend/src/modules/contracts/contract-terms.util.ts
//
// v1.0 — 🆕 NOUVEAU : validation + valeurs par défaut des conditions financières/juridiques du contrat.
//   Tout ce qui vient du formulaire est borné et nettoyé ici (le contrat figé ne contient jamais de
//   valeur hors limites, de caractère de contrôle ni de texte démesuré).
//
import { BadRequestException } from '@nestjs/common';
import { ContractBillingPeriod, ContractType, CurrencyCode } from '@prisma/client';
import type { ContractTerms, ContractTermsInput, TaxMode } from './contract.types';

const CURRENCIES = Object.values(CurrencyCode) as CurrencyCode[];
const BILLING = Object.values(ContractBillingPeriod) as ContractBillingPeriod[];
const TAX_MODES: TaxMode[] = ['EXCLUDING_TAX', 'INCLUDING_TAX', 'NOT_SUBJECT'];
const MAX_AMOUNT = 999_999_999_999;

/** Texte libre : retire les caractères de contrôle, compacte les espaces, borne la longueur. */
export function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/[ \t]+/g, ' ').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, max);
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function intInRange(value: unknown, min: number, max: number, fallback: number, label: string): number {
  const n = toNumber(value);
  if (n === null) return fallback;
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new BadRequestException(`${label} : valeur entière entre ${min} et ${max} attendue.`);
  }
  return n;
}

function money(value: unknown, label: string, required: boolean): number | null {
  const n = toNumber(value);
  if (n === null) {
    if (required) throw new BadRequestException(`${label} : montant obligatoire.`);
    return null;
  }
  if (n < 0 || n > MAX_AMOUNT) throw new BadRequestException(`${label} : montant invalide.`);
  return Math.round(n * 100) / 100;
}

function isoDay(value: unknown): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const d = new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

export function normalizeTerms(input: ContractTermsInput, fallbackCurrency: CurrencyCode): ContractTerms {
  if (!input || typeof input !== 'object') {
    throw new BadRequestException('Conditions du contrat manquantes.');
  }
  if (input.type !== 'PURCHASE' && input.type !== 'RENTAL') {
    throw new BadRequestException('Type de contrat invalide : « achat » ou « location » attendu.');
  }
  const type = input.type as ContractType;

  const amount = money(input.amount, 'Montant', true) as number;
  if (amount <= 0) throw new BadRequestException('Montant : doit être strictement positif.');

  const currency = input.currency && CURRENCIES.includes(input.currency) ? input.currency : fallbackCurrency;

  let billingPeriod: ContractBillingPeriod = 'ONE_TIME';
  let durationMonths: number | null = null;
  let autoRenew = false;
  let supportMonths: number | null = null;
  let maintenanceAmount: number | null = null;

  if (type === 'RENTAL') {
    billingPeriod = input.billingPeriod && BILLING.includes(input.billingPeriod) ? input.billingPeriod : 'MONTHLY';
    durationMonths = intInRange(input.durationMonths, 1, 120, 12, 'Durée (mois)');
    autoRenew = input.autoRenew === true;
  } else {
    supportMonths = intInRange(input.supportMonths, 0, 120, 12, 'Support inclus (mois)');
    maintenanceAmount = money(input.maintenanceAmount, 'Redevance de maintenance', false);
    if (maintenanceAmount !== null && maintenanceAmount <= 0) maintenanceAmount = null;
  }

  const depositAmount = money(input.depositAmount, type === 'PURCHASE' ? 'Acompte' : 'Dépôt de garantie', false);
  if (type === 'PURCHASE' && depositAmount !== null && depositAmount > amount) {
    throw new BadRequestException("Acompte : ne peut pas dépasser le prix d'achat.");
  }

  const commission = toNumber(input.commissionPercent);
  if (commission !== null && (commission < 0 || commission > 50)) {
    throw new BadRequestException('Commission : pourcentage entre 0 et 50 attendu.');
  }

  const latePenalty = toNumber(input.latePenaltyPercent);
  if (latePenalty !== null && (latePenalty < 0 || latePenalty > 100)) {
    throw new BadRequestException('Pénalités de retard : pourcentage entre 0 et 100 attendu.');
  }

  return {
    type,
    amount,
    currency,
    billingPeriod,
    durationMonths,
    startDate: isoDay(input.startDate),
    autoRenew,
    noticeDays: intInRange(input.noticeDays, 0, 365, 30, 'Préavis (jours)'),
    depositAmount: depositAmount && depositAmount > 0 ? depositAmount : null,
    paymentTermDays: intInRange(input.paymentTermDays, 0, 120, 30, 'Délai de paiement (jours)'),
    paymentMethod: cleanText(input.paymentMethod, 120) ?? 'Virement bancaire, Mobile Money ou tout autre moyen convenu par écrit',
    taxMode: input.taxMode && TAX_MODES.includes(input.taxMode) ? input.taxMode : 'INCLUDING_TAX',
    latePenaltyPercent: latePenalty ?? 10,
    commissionPercent: commission !== null && commission > 0 ? Math.round(commission * 100) / 100 : null,
    supportMonths,
    maintenanceAmount,
    signatureDeadlineDays: intInRange(input.signatureDeadlineDays, 1, 90, 15, 'Délai de signature (jours)'),
    specialConditions: cleanText(input.specialConditions, 4000),
    clientLegalForm: cleanText(input.clientLegalForm, 120),
    clientRepresentativeTitle: cleanText(input.clientRepresentativeTitle, 80),
  };
}
