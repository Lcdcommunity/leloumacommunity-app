// backend/src/common/utils/default-currency.util.ts
//
// v1.0 — 🆕 extrait tel quel de system-admin.service.ts (même table, même logique) pour être partagé
//   avec le module des contrats sans import circulaire. Comportement strictement inchangé.
//
import { CurrencyCode } from '@prisma/client';

const COUNTRY_TO_CURRENCY: Record<string, CurrencyCode> = {
  guinee: CurrencyCode.GNF,
  guinea: CurrencyCode.GNF,
  'republique de guinee': CurrencyCode.GNF,

  senegal: CurrencyCode.XOF,
  mali: CurrencyCode.XOF,
  "cote d'ivoire": CurrencyCode.XOF,
  'cote divoire': CurrencyCode.XOF,
  'ivory coast': CurrencyCode.XOF,
  'burkina faso': CurrencyCode.XOF,
  niger: CurrencyCode.XOF,
  togo: CurrencyCode.XOF,
  benin: CurrencyCode.XOF,
  'guinee bissau': CurrencyCode.XOF,
  'guinee-bissau': CurrencyCode.XOF,

  france: CurrencyCode.EUR,
  belgique: CurrencyCode.EUR,
  belgium: CurrencyCode.EUR,
  allemagne: CurrencyCode.EUR,
  germany: CurrencyCode.EUR,
  espagne: CurrencyCode.EUR,
  spain: CurrencyCode.EUR,
  italie: CurrencyCode.EUR,
  italy: CurrencyCode.EUR,
  portugal: CurrencyCode.EUR,
  'pays-bas': CurrencyCode.EUR,
  'pays bas': CurrencyCode.EUR,
  netherlands: CurrencyCode.EUR,
  luxembourg: CurrencyCode.EUR,
  irlande: CurrencyCode.EUR,
  ireland: CurrencyCode.EUR,

  'royaume-uni': CurrencyCode.GBP,
  'royaume uni': CurrencyCode.GBP,
  uk: CurrencyCode.GBP,
  'united kingdom': CurrencyCode.GBP,
  angleterre: CurrencyCode.GBP,

  suisse: CurrencyCode.CHF,
  switzerland: CurrencyCode.CHF,

  canada: CurrencyCode.CAD,

  'etats-unis': CurrencyCode.USD,
  'etats unis': CurrencyCode.USD,
  usa: CurrencyCode.USD,
  'united states': CurrencyCode.USD,
};

export function resolveDefaultCurrencyForCountry(country?: string | null): CurrencyCode {
  if (!country) return CurrencyCode.EUR;
  const normalized = country
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  return COUNTRY_TO_CURRENCY[normalized] ?? CurrencyCode.EUR;
}
