// backend/src/modules/form-lists/form-lists-policy.ts
//
// v1.0 — 🆕 NOUVEAU : règles pures (testables) des listes déroulantes des formulaires, PAR association.
//   Pourquoi : les communes d'origine, postes associatifs, professions et pays étaient écrits en dur dans une
//   dizaine d'écrans web. Chaque association les gère désormais elle-même (super admin).
//   • Les listes d'ORIGINE (commune, village) sont vides pour une nouvelle association : aucune donnée d'un client
//     n'est proposée aux autres ;
//   • Postes, professions et pays partent d'une base générique, entièrement modifiable.
//
export const LIST_CODES = ['originCommune', 'originVillage', 'associationRole', 'profession', 'country'] as const;
export type ListCode = (typeof LIST_CODES)[number];

export interface ListItem {
  value: string;
  /** Villages : commune de rattachement (facultatif). */
  parent?: string;
  /** Pays : indicatif téléphonique (ex. +224). */
  dial?: string;
  /** Pays : devise proposée à la création d'une antenne. */
  currency?: string;
}

export interface ListConfig {
  items: ListItem[];
  /** Libellé personnalisé du champ ; null = libellé d'origine de chaque écran. */
  label: string | null;
  /** Autoriser « Autre » (saisie libre). */
  allowOther: boolean;
}

export interface ResolvedList extends ListConfig {
  code: ListCode;
  /** false = la liste n'a jamais été enregistrée par l'association. */
  customized: boolean;
}

export const SETTING_PREFIX = 'formLists.';
export const MAX_ITEMS = 1000;
export const MAX_VALUE_LENGTH = 120;
export const MAX_LABEL_LENGTH = 60;
/** Devises proposées par le formulaire d'antenne. */
export const ITEM_CURRENCIES = ['GNF', 'XOF', 'USD', 'EUR'] as const;

export function settingKey(code: ListCode): string {
  return `${SETTING_PREFIX}${code}`;
}

export function isListCode(value: unknown): value is ListCode {
  return typeof value === 'string' && (LIST_CODES as readonly string[]).includes(value);
}

export function cleanValue(raw: unknown, max = MAX_VALUE_LENGTH): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, max).trim();
}

/** Clé de comparaison : insensible à la casse, aux accents et aux espaces multiples. */
export function compareKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** « Autre » est une option technique pilotée par `allowOther`, jamais un élément de liste. */
export function isReservedOther(value: string): boolean {
  const key = compareKey(value);
  return key === 'autre' || key === 'autre (non liste)';
}

function itemKey(code: ListCode, item: ListItem): string {
  // Deux communes peuvent avoir un village de même nom : la commune fait partie de l'identité du village.
  return code === 'originVillage' ? `${compareKey(item.value)}|${compareKey(item.parent ?? '')}` : compareKey(item.value);
}

export function sanitizeItems(code: ListCode, raw: unknown): ListItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const items: ListItem[] = [];

  for (const entry of raw) {
    const source = (typeof entry === 'string' ? { value: entry } : entry) as Partial<ListItem> | null;
    if (!source || typeof source !== 'object') continue;
    const value = cleanValue(source.value);
    if (!value || isReservedOther(value)) continue;

    const item: ListItem = { value };
    if (code === 'originVillage') {
      const parent = cleanValue(source.parent);
      if (parent) item.parent = parent;
    }
    if (code === 'country') {
      const dial = cleanValue(source.dial, 8).replace(/[^\d+]/g, '');
      if (/^\+\d{1,4}$/.test(dial)) item.dial = dial;
      const currency = cleanValue(source.currency, 3).toUpperCase();
      if ((ITEM_CURRENCIES as readonly string[]).includes(currency)) item.currency = currency;
    }

    const key = itemKey(code, item);
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
    if (items.length >= MAX_ITEMS) break;
  }
  return items;
}

/* ───────────────────────── Listes de départ ───────────────────────── */

const DEFAULT_ROLES = [
  'Membre (simple)',
  'Président(e)',
  'Vice-président(e)',
  'Secrétaire Général(e)',
  'Secrétaire adjoint(e)',
  "Secrétaire à l'organisation",
  "Secrétaire à l'information",
  'Trésorier / Trésorière',
  'Trésorier adjoint / Trésorière adjointe',
  'Chargé(e) de communication',
  'Chargé(e) de mission',
  'Commissaire aux comptes',
  'Responsable jeunesse',
  'Responsable des femmes',
  'Coordinateur / Coordinatrice',
  'Conseiller / Conseillère',
];

const DEFAULT_PROFESSIONS = [
  'Étudiant(e)',
  'Employé(e)',
  'Ouvrier(ère)',
  'Fonctionnaire',
  'Indépendant / Entrepreneur',
  'Profession libérale',
  'Cadre / Dirigeant',
  'Artisan / Commerçant',
  'Agriculteur',
  'Sans emploi',
  'Retraité(e)',
];

const DEFAULT_COUNTRIES: ListItem[] = [
  { value: 'Afrique du Sud', dial: '+27' },
  { value: 'Allemagne', dial: '+49', currency: 'EUR' },
  { value: 'Angola', dial: '+244' },
  { value: 'Belgique', dial: '+32', currency: 'EUR' },
  { value: 'Bénin', dial: '+229', currency: 'XOF' },
  { value: 'Burkina Faso', dial: '+226', currency: 'XOF' },
  { value: 'Cameroun', dial: '+237' },
  { value: 'Canada', dial: '+1', currency: 'USD' },
  { value: "Côte d'Ivoire", dial: '+225', currency: 'XOF' },
  { value: 'Espagne', dial: '+34', currency: 'EUR' },
  { value: 'États-Unis', dial: '+1', currency: 'USD' },
  { value: 'France', dial: '+33', currency: 'EUR' },
  { value: 'Gambie', dial: '+220' },
  { value: 'Guinée', dial: '+224', currency: 'GNF' },
  { value: 'Guinée-Bissau', dial: '+245', currency: 'XOF' },
  { value: 'Italie', dial: '+39', currency: 'EUR' },
  { value: 'Libéria', dial: '+231' },
  { value: 'Mali', dial: '+223', currency: 'XOF' },
  { value: 'Maroc', dial: '+212' },
  { value: 'Mozambique', dial: '+258' },
  { value: 'Niger', dial: '+227', currency: 'XOF' },
  { value: 'Portugal', dial: '+351', currency: 'EUR' },
  { value: 'Royaume-Uni', dial: '+44', currency: 'EUR' },
  { value: 'Sénégal', dial: '+221', currency: 'XOF' },
  { value: 'Sierra Leone', dial: '+232' },
  { value: 'Suisse', dial: '+41', currency: 'EUR' },
  { value: 'Togo', dial: '+228', currency: 'XOF' },
];

export function defaultItems(code: ListCode, legacyOrigins: string[] = []): ListItem[] {
  switch (code) {
    case 'associationRole':
      return DEFAULT_ROLES.map((value) => ({ value }));
    case 'profession':
      return DEFAULT_PROFESSIONS.map((value) => ({ value }));
    case 'country':
      return DEFAULT_COUNTRIES.map((item) => ({ ...item }));
    case 'originCommune':
      // Ancien champ Association.originLocalities, repris tant que la liste n'a pas été enregistrée ici.
      return sanitizeItems(code, legacyOrigins);
    default:
      return [];
  }
}

export function resolveList(code: ListCode, stored: unknown, legacyOrigins: string[] = []): ResolvedList {
  if (stored && typeof stored === 'object' && Array.isArray((stored as ListConfig).items)) {
    const config = stored as Partial<ListConfig>;
    return {
      code,
      items: sanitizeItems(code, config.items),
      label: cleanValue(config.label, MAX_LABEL_LENGTH) || null,
      allowOther: config.allowOther !== false,
      customized: true,
    };
  }
  return { code, items: defaultItems(code, legacyOrigins), label: null, allowOther: true, customized: false };
}

/* ───────────────────────── Renommage ───────────────────────── */

/**
 * Renomme `from` en `to` dans une liste. Si `to` existe déjà, les deux entrées sont fusionnées.
 * Une valeur absente de la liste laisse celle-ci inchangée (elle ne concerne alors que les fiches).
 */
export function renameInItems(code: ListCode, items: ListItem[], from: string, to: string, parent?: string): ListItem[] {
  const matches = (item: ListItem) =>
    item.value === from && (code !== 'originVillage' || parent === undefined || (item.parent ?? '') === parent);
  if (!items.some(matches)) return items;
  // Les entrées qui portent déjà le nom cible absorbent celles qu'on renomme.
  const taken = new Set(items.filter((item) => !matches(item)).map((item) => itemKey(code, item)));
  const result: ListItem[] = [];
  for (const item of items) {
    if (!matches(item)) {
      result.push(item);
      continue;
    }
    const next: ListItem = { ...item, value: to };
    const key = itemKey(code, next);
    if (taken.has(key)) continue;
    taken.add(key);
    result.push(next);
  }
  return result;
}

/** Après le renommage d'une commune : les villages rattachés suivent. */
export function renameVillageParent(items: ListItem[], from: string, to: string): ListItem[] {
  if (!items.some((item) => item.parent === from)) return items;
  return sanitizeItems(
    'originVillage',
    items.map((item) => (item.parent === from ? { ...item, parent: to } : item)),
  );
}
