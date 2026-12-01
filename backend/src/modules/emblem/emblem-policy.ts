// backend/src/modules/emblem/emblem-policy.ts
//
// v1.0 — 🆕 NOUVEAU : règles pures de l'emblème d'une association (drapeau affiché sur la carte de membre, le profil,
//   le menu mobile et la fenêtre d'accueil). Le drapeau était écrit en dur dans le web, identique pour tous les clients.
//   Réglage : AssociationSetting clé `identity.emblem`. Quatre modes :
//     FLAG   → drapeau d'un pays du catalogue ci-dessous
//     COLORS → bandes aux couleurs choisies par l'association
//     IMAGE  → image envoyée par l'association (blason, drapeau complexe…)
//     NONE   → aucun emblème (valeur par défaut d'une nouvelle association)
//   Le catalogue vit ICI uniquement : le web dessine ce que l'API lui décrit.
//

export const EMBLEM_SETTING_KEY = 'identity.emblem';
export const EMBLEM_MODES = ['FLAG', 'COLORS', 'IMAGE', 'NONE'] as const;
export const STRIPE_DIRECTIONS = ['VERTICAL', 'HORIZONTAL'] as const;
export const MAX_COLORS = 5;

export type EmblemMode = (typeof EMBLEM_MODES)[number];
export type StripeDirection = (typeof STRIPE_DIRECTIONS)[number];
export type SymbolShape = 'STAR' | 'DISC' | 'PENTAGRAM';

export interface FlagDesign {
  direction: StripeDirection;
  stripes: { color: string; weight: number }[];
  /** Bande verticale côté mât (part de la largeur). */
  hoist?: { color: string; ratio: number };
  /** Symbole : centre en part de la largeur / hauteur, taille en part de la hauteur. */
  symbol?: { shape: SymbolShape; color: string; x: number; y: number; size: number };
}

export interface CatalogFlag {
  code: string;
  name: string;
  design: FlagDesign;
}

export interface EmblemConfig {
  mode: EmblemMode;
  countryCode?: string;
  colors?: string[];
  direction?: StripeDirection;
  imageFileId?: string;
}

export interface ResolvedEmblem {
  mode: EmblemMode;
  label: string | null;
  countryCode: string | null;
  emoji: string | null;
  design: FlagDesign | null;
  imageUrl: string | null;
}

const bands = (direction: StripeDirection, ...stripes: (string | [string, number])[]): FlagDesign => ({
  direction,
  stripes: stripes.map((stripe) =>
    typeof stripe === 'string' ? { color: stripe, weight: 1 } : { color: stripe[0], weight: stripe[1] },
  ),
});
const vertical = (...stripes: (string | [string, number])[]) => bands('VERTICAL', ...stripes);
const horizontal = (...stripes: (string | [string, number])[]) => bands('HORIZONTAL', ...stripes);
const centered = (design: FlagDesign, shape: SymbolShape, color: string, size: number): FlagDesign => ({
  ...design,
  symbol: { shape, color, x: 0.5, y: 0.5, size },
});

/** Drapeaux dessinables fidèlement avec des bandes et un symbole simple. Les autres : mode IMAGE. */
export const FLAG_CATALOG: CatalogFlag[] = [
  { code: 'GN', name: 'Guinée', design: vertical('#CE1126', '#FCD116', '#009460') },
  { code: 'SN', name: 'Sénégal', design: centered(vertical('#00853F', '#FDEF42', '#E31B23'), 'STAR', '#00853F', 0.42) },
  { code: 'ML', name: 'Mali', design: vertical('#14B53A', '#FCD116', '#CE1126') },
  { code: 'CI', name: "Côte d'Ivoire", design: vertical('#F77F00', '#FFFFFF', '#009E60') },
  {
    code: 'GW',
    name: 'Guinée-Bissau',
    design: {
      ...horizontal('#FCD116', '#009E49'),
      hoist: { color: '#CE1126', ratio: 0.34 },
      symbol: { shape: 'STAR', color: '#000000', x: 0.17, y: 0.5, size: 0.34 },
    },
  },
  { code: 'GM', name: 'Gambie', design: horizontal(['#CE1126', 6], ['#FFFFFF', 1], ['#0C1C8C', 4], ['#FFFFFF', 1], ['#3A7728', 6]) },
  { code: 'SL', name: 'Sierra Leone', design: horizontal('#1EB53A', '#FFFFFF', '#0072C6') },
  { code: 'BF', name: 'Burkina Faso', design: centered(horizontal('#EF2B2D', '#009E49'), 'STAR', '#FCD116', 0.4) },
  { code: 'NE', name: 'Niger', design: centered(horizontal('#E05206', '#FFFFFF', '#0DB02B'), 'DISC', '#E05206', 0.26) },
  {
    code: 'BJ',
    name: 'Bénin',
    design: { ...horizontal('#FCD116', '#E8112D'), hoist: { color: '#008751', ratio: 0.4 } },
  },
  { code: 'GH', name: 'Ghana', design: centered(horizontal('#CE1126', '#FCD116', '#006B3F'), 'STAR', '#000000', 0.34) },
  { code: 'NG', name: 'Nigeria', design: vertical('#008751', '#FFFFFF', '#008751') },
  { code: 'CM', name: 'Cameroun', design: centered(vertical('#007A5E', '#CE1126', '#FCD116'), 'STAR', '#FCD116', 0.36) },
  { code: 'GA', name: 'Gabon', design: horizontal('#009E60', '#FCD116', '#3A75C4') },
  { code: 'TD', name: 'Tchad', design: vertical('#002664', '#FECB00', '#C60C30') },
  {
    code: 'MG',
    name: 'Madagascar',
    design: { ...horizontal('#FC3D32', '#007E3A'), hoist: { color: '#FFFFFF', ratio: 0.34 } },
  },
  { code: 'MA', name: 'Maroc', design: centered(horizontal('#C1272D'), 'PENTAGRAM', '#006233', 0.5) },
  { code: 'FR', name: 'France', design: vertical('#0055A4', '#FFFFFF', '#EF4135') },
  { code: 'BE', name: 'Belgique', design: vertical('#000000', '#FAE042', '#ED2939') },
  { code: 'IT', name: 'Italie', design: vertical('#009246', '#FFFFFF', '#CE2B37') },
  { code: 'DE', name: 'Allemagne', design: horizontal('#000000', '#DD0000', '#FFCE00') },
  { code: 'NL', name: 'Pays-Bas', design: horizontal('#AE1C28', '#FFFFFF', '#21468B') },
];

const HEX = /^#[0-9a-f]{6}$/i;

export function findFlag(code: unknown): CatalogFlag | undefined {
  if (typeof code !== 'string') return undefined;
  const wanted = code.trim().toUpperCase();
  return FLAG_CATALOG.find((flag) => flag.code === wanted);
}

/** « GN » → 🇬🇳 (paire d'indicateurs régionaux). */
export function flagEmoji(code: string): string {
  return String.fromCodePoint(...[...code.toUpperCase()].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}

/** Valide une configuration (saisie ou relue en base). Ne garde que les champs utiles au mode choisi. */
export function parseEmblemConfig(input: unknown): { config: EmblemConfig } | { error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Réglage d’emblème invalide.' };
  const raw = input as Record<string, unknown>;

  switch (raw.mode) {
    case 'NONE':
      return { config: { mode: 'NONE' } };
    case 'FLAG': {
      const flag = findFlag(raw.countryCode);
      if (!flag) return { error: 'Choisissez un drapeau dans la liste.' };
      return { config: { mode: 'FLAG', countryCode: flag.code } };
    }
    case 'COLORS': {
      const colors = Array.isArray(raw.colors) ? raw.colors : [];
      if (colors.length < 1 || colors.length > MAX_COLORS) {
        return { error: `Choisissez entre 1 et ${MAX_COLORS} couleurs.` };
      }
      if (!colors.every((color): color is string => typeof color === 'string' && HEX.test(color))) {
        return { error: 'Chaque couleur doit être au format #RRGGBB.' };
      }
      const direction: StripeDirection = raw.direction === 'HORIZONTAL' ? 'HORIZONTAL' : 'VERTICAL';
      return { config: { mode: 'COLORS', colors: colors.map((color) => color.toUpperCase()), direction } };
    }
    case 'IMAGE': {
      const imageFileId = typeof raw.imageFileId === 'string' ? raw.imageFileId.trim() : '';
      if (!imageFileId || imageFileId.length > 64) return { error: 'Envoyez d’abord l’image de l’emblème.' };
      return { config: { mode: 'IMAGE', imageFileId } };
    }
    default:
      return { error: 'Type d’emblème inconnu.' };
  }
}

export const NO_EMBLEM: ResolvedEmblem = {
  mode: 'NONE',
  label: null,
  countryCode: null,
  emoji: null,
  design: null,
  imageUrl: null,
};

/** Description prête à dessiner. Un réglage absent, illisible ou une image disparue donnent « aucun emblème ». */
export function resolveEmblem(config: EmblemConfig | null, imageUrl: string | null = null): ResolvedEmblem {
  if (!config) return NO_EMBLEM;
  if (config.mode === 'FLAG') {
    const flag = findFlag(config.countryCode);
    if (!flag) return NO_EMBLEM;
    return {
      ...NO_EMBLEM,
      mode: 'FLAG',
      label: flag.name,
      countryCode: flag.code,
      emoji: flagEmoji(flag.code),
      design: flag.design,
    };
  }
  if (config.mode === 'COLORS' && config.colors?.length) {
    return { ...NO_EMBLEM, mode: 'COLORS', design: bands(config.direction ?? 'VERTICAL', ...config.colors) };
  }
  if (config.mode === 'IMAGE' && imageUrl) {
    return { ...NO_EMBLEM, mode: 'IMAGE', imageUrl };
  }
  return NO_EMBLEM;
}
