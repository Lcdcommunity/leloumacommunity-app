// web/lib/phone.ts
//
// v1.0 — 🆕 Format international des numéros (mêmes règles que le serveur, `accounts/identifiers.ts`).
//

/** Pays où le « 0 » initial fait partie du numéro international. */
const KEEP_ZERO_DIALS = ['225', '229', '242', '39'];
const TRUNK_ZERO_DIALS = ['33', '32', '41', '44', '49', '31', '212'];

export const digitsOf = (raw: string) => raw.replace(/[^0-9]/g, '');
export const isInternational = (raw: string) => /^\s*(\+|00)/.test(raw);

function toInternational(value: string): string | null {
  let digits = digitsOf(value);
  if (value.startsWith('00')) digits = digits.slice(2);
  else if (!value.startsWith('+')) return null;
  const dial = TRUNK_ZERO_DIALS.find((d) => digits.startsWith(`${d}0`));
  if (dial) digits = dial + digits.slice(dial.length + 1);
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
}

export function normalizePhone(raw: string, dial?: string | null): string | null {
  const value = raw.trim();
  if (isInternational(value)) return toInternational(value);
  const code = digitsOf(dial ?? '');
  let digits = digitsOf(value);
  if (!code || digits.length < 6) return null;
  if (digits.startsWith(code) && digits.length - code.length >= 8) return toInternational(`+${digits}`);
  if (digits.startsWith('0') && !KEEP_ZERO_DIALS.includes(code)) digits = digits.slice(1);
  return toInternational(`+${code}${digits}`);
}

/**
 * Sépare un numéro enregistré en indicatif + reste.
 * `dial` null : numéro sans indicatif ; `''` : indicatif absent de la liste (numéro montré en entier).
 */
export function splitPhone(value: string, dials: string[]): { dial: string | null; national: string } {
  const raw = value.trim();
  if (!isInternational(raw)) return { dial: null, national: raw };
  const digits = digitsOf(raw).slice(raw.startsWith('00') ? 2 : 0);
  const dial = [...dials].sort((a, b) => b.length - a.length).find((d) => digits.startsWith(digitsOf(d)));
  return dial ? { dial, national: digits.slice(digitsOf(dial).length) } : { dial: '', national: raw };
}

export function composePhone(national: string, dial: string): string {
  const value = national.trim();
  if (!value) return '';
  if (isInternational(value) || !dial) return value;
  return normalizePhone(value, dial) ?? `${dial}${digitsOf(value)}`;
}
