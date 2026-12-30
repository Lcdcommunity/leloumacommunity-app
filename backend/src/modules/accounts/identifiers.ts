// backend/src/modules/accounts/identifiers.ts
//
// v1.0 — 🆕 Règles PURES de l'identifiant de connexion : e-mail OU numéro de téléphone.
//
// Les numéros restent saisis librement en base. On les compare sur les chiffres :
//   « +33 6 12 34 56 78 », « 0033612345678 » et « 06 12 34 56 78 » désignent le même téléphone.
//

/** Indicatifs dont le « 0 » national disparaît après l'indicatif (+33 06… → +336…). Ailleurs (ex. +225) il compte. */
const TRUNK_ZERO_DIALS = ['33', '32', '41', '44', '49', '31'];

export function isEmailIdentifier(raw: string): boolean {
  return raw.includes('@');
}

export function cleanEmail(raw: string | null | undefined): string | null {
  const value = String(raw ?? '').trim().toLowerCase();
  return value.length > 0 ? value : null;
}

export function digitsOf(raw: string | null | undefined): string {
  return String(raw ?? '').replace(/[^0-9]/g, '');
}

/** « +33612345678 » si le numéro porte un indicatif (+ ou 00) et a une longueur plausible, sinon null. */
export function toInternationalPhone(raw: string | null | undefined): string | null {
  const value = String(raw ?? '').trim();
  let digits = digitsOf(value);
  if (value.startsWith('00')) digits = digits.slice(2);
  else if (!value.startsWith('+')) return null;

  for (const dial of TRUNK_ZERO_DIALS) {
    if (digits.startsWith(`${dial}0`)) {
      digits = dial + digits.slice(dial.length + 1);
      break;
    }
  }
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
}

/** 7 derniers chiffres : clé de recherche (index SQL `users_phone_tail_idx`). Null si trop court. */
export function phoneTail(raw: string | null | undefined): string | null {
  const digits = digitsOf(raw);
  return digits.length >= 7 ? digits.slice(-7) : null;
}

/** Le numéro enregistré et le numéro saisi désignent-ils le même téléphone ? */
export function samePhone(stored: string | null | undefined, typed: string | null | undefined): boolean {
  const a = toInternationalPhone(stored);
  const b = toInternationalPhone(typed);
  if (a && b) return a === b;

  const da = a ? a.slice(1) : digitsOf(stored).replace(/^0+/, '');
  const db = b ? b.slice(1) : digitsOf(typed).replace(/^0+/, '');
  const [short, long] = da.length <= db.length ? [da, db] : [db, da];
  if (short.length < 7) return false;
  // Deux numéros sans indicatif doivent être identiques ; avec un seul indicatif, le national est la fin de l'international.
  return !a && !b ? short === long : long.endsWith(short);
}
