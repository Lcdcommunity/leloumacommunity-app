// backend/src/modules/contracts/contract-format.util.ts
//
// v1.0 — 🆕 NOUVEAU : mise en forme des montants (chiffres + lettres), dates et échéanciers du contrat.
//   Fichier isolé, sans dépendance : aucun autre module n'est modifié.
//   Les espaces insécables (U+00A0) sont utilisés dans les nombres : ils sont gérés par la police
//   standard du PDF (WinAnsi), contrairement à l'espace fine insécable (U+202F) d'Intl.
//
import { CurrencyCode } from '@prisma/client';

const NBSP = ' ';

const UNITS = [
  'zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix',
  'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf',
];
const TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];

/** 0–99. `final` = le nombre termine le mot (règle du « quatre-vingts » invariable devant un nom). */
function below100(n: number, final: boolean): string {
  if (n < 20) return UNITS[n];
  const t = Math.floor(n / 10);
  const u = n % 10;
  if (t <= 6) {
    if (u === 0) return TENS[t];
    if (u === 1) return `${TENS[t]} et un`;
    return `${TENS[t]}-${UNITS[u]}`;
  }
  if (t === 7) {
    // 70–79 : soixante-dix, soixante et onze, soixante-douze…
    const r = 10 + u;
    if (r === 11) return 'soixante et onze';
    return `soixante-${UNITS[r]}`;
  }
  // 80–99
  if (t === 8) {
    if (u === 0) return final ? 'quatre-vingts' : 'quatre-vingt';
    return `quatre-vingt-${UNITS[u]}`;
  }
  return `quatre-vingt-${UNITS[10 + u]}`;
}

/** 0–999. */
function below1000(n: number, final: boolean): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  let out = '';
  if (h > 0) {
    if (h === 1) out = 'cent';
    else out = `${UNITS[h]} cent${r === 0 && final ? 's' : ''}`;
  }
  if (r > 0) {
    out += (out ? ' ' : '') + below100(r, final);
  }
  return out;
}

/** Entier positif (jusqu'à 999 999 999 999 999) en lettres, orthographe française traditionnelle. */
export function integerToFrenchWords(value: number): string {
  let n = Math.floor(Math.abs(value));
  if (!Number.isFinite(n)) return '';
  if (n === 0) return 'zéro';
  if (n > 999_999_999_999_999) return String(n);

  const groups: number[] = [];
  while (n > 0) {
    groups.push(n % 1000);
    n = Math.floor(n / 1000);
  }
  const scales = ['', 'mille', 'million', 'milliard', 'billion'];
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g === 0) continue;
    if (i === 0) {
      parts.push(below1000(g, true));
    } else if (i === 1) {
      parts.push(g === 1 ? 'mille' : `${below1000(g, false)} mille`);
    } else {
      const plural = g > 1 ? 's' : '';
      parts.push(`${below1000(g, false)} ${scales[i]}${plural}`);
    }
  }
  return parts.join(' ');
}

const CURRENCY_WORDS: Record<CurrencyCode, { major: [string, string]; minor: [string, string] | null }> = {
  EUR: { major: ['euro', 'euros'], minor: ['centime', 'centimes'] },
  USD: { major: ['dollar américain', 'dollars américains'], minor: ['cent', 'cents'] },
  GNF: { major: ['franc guinéen', 'francs guinéens'], minor: null },
  XOF: { major: ['franc CFA (XOF)', 'francs CFA (XOF)'], minor: null },
  GBP: { major: ['livre sterling', 'livres sterling'], minor: ['penny', 'pence'] },
  CAD: { major: ['dollar canadien', 'dollars canadiens'], minor: ['cent', 'cents'] },
  CHF: { major: ['franc suisse', 'francs suisses'], minor: ['centime', 'centimes'] },
};

const CURRENCY_SYMBOL: Record<CurrencyCode, string> = {
  EUR: '€',
  USD: '$ US',
  GNF: 'GNF',
  XOF: 'F CFA',
  GBP: '£',
  CAD: '$ CA',
  CHF: 'CHF',
};

function hasMinorUnit(currency: CurrencyCode): boolean {
  return CURRENCY_WORDS[currency].minor !== null;
}

/** Arrondit au nombre de décimales de la devise (GNF / XOF : entier). */
export function roundForCurrency(amount: number, currency: CurrencyCode): number {
  return hasMinorUnit(currency) ? Math.round(amount * 100) / 100 : Math.round(amount);
}

/** « 1 500,00 € » (espaces insécables, virgule décimale). */
export function formatMoney(amount: number, currency: CurrencyCode): string {
  const v = roundForCurrency(amount, currency);
  const decimals = hasMinorUnit(currency) ? 2 : 0;
  const fixed = Math.abs(v).toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const num = decPart ? `${grouped},${decPart}` : grouped;
  return `${v < 0 ? '-' : ''}${num}${NBSP}${CURRENCY_SYMBOL[currency]}`;
}

/** « mille cinq cents euros et cinquante centimes ». */
export function amountToFrenchWords(amount: number, currency: CurrencyCode): string {
  const v = roundForCurrency(Math.abs(amount), currency);
  const major = Math.floor(v);
  const cfg = CURRENCY_WORDS[currency];
  const majorWord = `${integerToFrenchWords(major)} ${major > 1 ? cfg.major[1] : cfg.major[0]}`;
  if (!cfg.minor) return majorWord;
  const minor = Math.round((v - major) * 100);
  if (minor === 0) return majorWord;
  return `${majorWord} et ${integerToFrenchWords(minor)} ${minor > 1 ? cfg.minor[1] : cfg.minor[0]}`;
}

const MONTHS_FR = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];

/** « 11 novembre 2026 » (UTC, indépendant du fuseau du serveur). */
export function formatDateFr(date: Date): string {
  const d = date.getUTCDate();
  return `${d === 1 ? '1er' : d} ${MONTHS_FR[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** « 11 novembre 2026 à 21:19:04 UTC (heure de Conakry) » — Conakry = UTC+0. */
export function formatDateTimeFr(date: Date): string {
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${formatDateFr(date)} à ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC (heure de Conakry)`;
}

/** Ajoute des mois en UTC en conservant le jour (borné au dernier jour du mois cible). */
export function addMonthsUtc(date: Date, months: number): Date {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + months;
  const day = date.getUTCDate();
  const target = new Date(Date.UTC(y, m, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(day, lastDay)));
}

export const BILLING_MONTHS: Record<string, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  SEMIANNUAL: 6,
  ANNUAL: 12,
};

export const BILLING_LABEL: Record<string, string> = {
  ONE_TIME: 'paiement unique',
  MONTHLY: 'mensuelle',
  QUARTERLY: 'trimestrielle',
  SEMIANNUAL: 'semestrielle',
  ANNUAL: 'annuelle',
};

export const BILLING_ADVERB: Record<string, string> = {
  MONTHLY: 'chaque mois',
  QUARTERLY: 'chaque trimestre',
  SEMIANNUAL: 'chaque semestre',
  ANNUAL: 'chaque année',
};
