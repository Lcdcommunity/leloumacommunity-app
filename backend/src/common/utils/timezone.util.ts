// backend/src/common/utils/timezone.util.ts
//
// v1.1 — 🌍 LANGUES : formatDateTimeInZone() accepte deux options facultatives
//   (`joiner` : mot entre la date et l'heure, `zoneLabel` : fabrique du libellé
//   de fuseau) pour écrire « 11/11/2026 at 11:58 (Conakry time, UTC) » en
//   anglais, etc. Sans ces options : sortie strictement identique à v1.0.
//
// v1.0 — 🆕 NOUVEAU : utilitaires de fuseaux horaires (IANA), sans dépendance.
//   Problème corrigé : les emails d'événements formataient l'heure avec le
//   fuseau du SERVEUR (UTC chez l'hébergeur) alors que l'application affiche
//   l'heure locale de l'appareil du membre → horaires différents entre l'appli
//   et l'email. Ces fonctions permettent de formater une date dans le fuseau
//   du DESTINATAIRE (déduit de sa position : fuseau détecté par l'appareil,
//   sinon pays de résidence, sinon Europe/Paris).
//

export const DEFAULT_TIMEZONE = 'Europe/Paris';

/** Normalise un libellé : minuscules, sans accents, ponctuation → espace. */
function normalizeKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Pays (noms français/anglais usuels + codes ISO) → fuseau IANA principal.
// Les pays multi-fuseaux (Canada, États-Unis, RDC, Brésil…) reçoivent le
// fuseau de leur principale zone ; l'appareil du membre (fuseau détecté)
// affine ensuite ce choix automatiquement.
const COUNTRY_TIMEZONES_RAW: Array<[string[], string]> = [
  [['guinee', 'guinea', 'gn'], 'Africa/Conakry'],
  [['france', 'fr'], 'Europe/Paris'],
  [['senegal', 'sn'], 'Africa/Dakar'],
  [['cote d ivoire', 'cote divoire', 'ivory coast', 'ci'], 'Africa/Abidjan'],
  [['mali', 'ml'], 'Africa/Bamako'],
  [['maroc', 'morocco', 'ma'], 'Africa/Casablanca'],
  [['canada', 'ca'], 'America/Toronto'],
  [['etats unis', 'etats unis d amerique', 'usa', 'united states', 'us'], 'America/New_York'],
  [['belgique', 'belgium', 'be'], 'Europe/Brussels'],
  [['suisse', 'switzerland', 'ch'], 'Europe/Zurich'],
  [['allemagne', 'germany', 'de'], 'Europe/Berlin'],
  [['royaume uni', 'united kingdom', 'angleterre', 'uk', 'gb'], 'Europe/London'],
  [['espagne', 'spain', 'es'], 'Europe/Madrid'],
  [['italie', 'italy', 'it'], 'Europe/Rome'],
  [['sierra leone', 'sl'], 'Africa/Freetown'],
  [['liberia', 'lr'], 'Africa/Monrovia'],
  [['guinee bissau', 'guinea bissau', 'gw'], 'Africa/Bissau'],
  [['gambie', 'gambia', 'gm'], 'Africa/Banjul'],
  [['angola', 'ao'], 'Africa/Luanda'],
  [['cameroun', 'cameroon', 'cm'], 'Africa/Douala'],
  [['niger', 'ne'], 'Africa/Niamey'],
  [['afrique du sud', 'south africa', 'za'], 'Africa/Johannesburg'],
  [['mozambique', 'mz'], 'Africa/Maputo'],
  [['portugal', 'pt'], 'Europe/Lisbon'],
  // Autres pays fréquents (diaspora / Afrique de l'Ouest et centrale)
  [['burkina faso', 'bf'], 'Africa/Ouagadougou'],
  [['togo', 'tg'], 'Africa/Lome'],
  [['benin', 'bj'], 'Africa/Porto-Novo'],
  [['mauritanie', 'mauritania', 'mr'], 'Africa/Nouakchott'],
  [['ghana', 'gh'], 'Africa/Accra'],
  [['nigeria', 'ng'], 'Africa/Lagos'],
  [['gabon', 'ga'], 'Africa/Libreville'],
  [['congo', 'republique du congo', 'congo brazzaville', 'cg'], 'Africa/Brazzaville'],
  [['rdc', 'republique democratique du congo', 'congo kinshasa', 'cd'], 'Africa/Kinshasa'],
  [['tchad', 'chad', 'td'], 'Africa/Ndjamena'],
  [['algerie', 'algeria', 'dz'], 'Africa/Algiers'],
  [['tunisie', 'tunisia', 'tn'], 'Africa/Tunis'],
  [['egypte', 'egypt', 'eg'], 'Africa/Cairo'],
  [['luxembourg', 'lu'], 'Europe/Luxembourg'],
  [['pays bas', 'netherlands', 'hollande', 'nl'], 'Europe/Amsterdam'],
  [['irlande', 'ireland', 'ie'], 'Europe/Dublin'],
  [['suede', 'sweden', 'se'], 'Europe/Stockholm'],
  [['norvege', 'norway', 'no'], 'Europe/Oslo'],
  [['turquie', 'turkey', 'tr'], 'Europe/Istanbul'],
  [['emirats arabes unis', 'uae', 'ae'], 'Asia/Dubai'],
  [['arabie saoudite', 'saudi arabia', 'sa'], 'Asia/Riyadh'],
  [['qatar', 'qa'], 'Asia/Qatar'],
  [['chine', 'china', 'cn'], 'Asia/Shanghai'],
  [['bresil', 'brazil', 'br'], 'America/Sao_Paulo'],
];

const COUNTRY_TIMEZONES: Map<string, string> = new Map(
  COUNTRY_TIMEZONES_RAW.flatMap(([names, tz]) => names.map((n) => [normalizeKey(n), tz] as [string, string])),
);

/** true si `tz` est un identifiant IANA reconnu par le moteur Intl. */
export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.trim().length === 0 || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('fr-FR', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Fuseau IANA principal d'un pays (nom ou code), ou null s'il est inconnu. */
export function timezoneFromCountry(country?: string | null): string | null {
  if (!country || !country.trim()) return null;
  return COUNTRY_TIMEZONES.get(normalizeKey(country)) ?? null;
}

/**
 * Fuseau d'affichage d'un membre.
 *  1. fuseau enregistré s'il a été détecté par l'appareil (≠ valeur par défaut) ;
 *  2. sinon fuseau du pays de résidence (la colonne `timezone` vaut
 *     « Europe/Paris » par défaut pour TOUS les comptes, y compris en Guinée,
 *     elle ne prouve donc rien tant qu'elle n'a pas été synchronisée) ;
 *  3. sinon fuseau enregistré, sinon Europe/Paris.
 */
export function resolveUserTimezone(user: { timezone?: string | null; country?: string | null }): string {
  const stored = user.timezone?.trim();
  if (stored && stored !== DEFAULT_TIMEZONE && isValidTimeZone(stored)) return stored;

  const fromCountry = timezoneFromCountry(user.country);
  if (fromCountry) return fromCountry;

  if (stored && isValidTimeZone(stored)) return stored;
  return DEFAULT_TIMEZONE;
}

/** « Africa/Conakry » → « Conakry » ; « America/Port_of_Spain » → « Port of Spain ». */
export function timezoneCityLabel(tz: string): string {
  const last = tz.split('/').pop() ?? tz;
  return last.replace(/_/g, ' ');
}

/**
 * Formate une date dans le fuseau donné : « 11/11/2026 à 11:58 ».
 * `withZoneLabel` ajoute « (heure de Conakry, UTC) » — utile dans les emails
 * pour que le destinataire sache de quelle heure on parle.
 */
export function formatDateTimeInZone(
  date: Date | string,
  timeZone: string = DEFAULT_TIMEZONE,
  options: {
    withZoneLabel?: boolean;
    locale?: string;
    joiner?: string; // défaut ' à '
    zoneLabel?: (city: string, offset: string) => string; // défaut « (heure de X, UTC) »
  } = {},
): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '';

  const tz = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
  const locale = options.locale ?? 'fr-FR';

  const datePart = new Intl.DateTimeFormat(locale, {
    timeZone: tz,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);

  const timePart = new Intl.DateTimeFormat(locale, {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);

  let result = `${datePart}${options.joiner ?? ' à '}${timePart}`;

  if (options.withZoneLabel) {
    let offset = '';
    try {
      offset =
        new Intl.DateTimeFormat(locale, { timeZone: tz, timeZoneName: 'shortOffset' })
          .formatToParts(d)
          .find((p) => p.type === 'timeZoneName')?.value ?? '';
    } catch {
      offset = '';
    }
    const city = timezoneCityLabel(tz);
    result += ` ${options.zoneLabel ? options.zoneLabel(city, offset) : `(heure de ${city}${offset ? `, ${offset}` : ''})`}`;
  }

  return result;
}
