// backend/src/modules/public-showcase/showcase-policy.ts
//
// v1.0 — 🆕 NOUVEAU : règles PURES (testables) de la vitrine publique des projets d'une association.
//   Réglage par association : `AssociationSetting` clé `landing.projects`
//   = {"enabled":true,"mode":"AUTO","statuses":["APPROVED","IN_PROGRESS","ON_HOLD","COMPLETED"],"maxItems":6,"projectIds":[]}
//   • AUTO   : tous les projets de l'association dont le statut est autorisé ET ouverts aux membres
//              (`isPublicToMembers`) ;
//   • MANUAL : uniquement les projets cochés par le bureau (`projectIds`), quel que soit `isPublicToMembers`.
//   Un projet ARCHIVÉ n'est JAMAIS affiché. Aucun montant, budget ni donnée personnelle n'est exposé.
//
export const SHOWCASE_SETTING_KEY = 'landing.projects';

/** Statuts que le bureau peut choisir d'afficher (ARCHIVED est toujours exclu). */
export const PUBLISHABLE_STATUSES = [
  'PROPOSED',
  'UNDER_REVIEW',
  'MEMBER_APPROVAL_PENDING',
  'APPROVED',
  'IN_PROGRESS',
  'ON_HOLD',
  'COMPLETED',
  'CANCELLED',
] as const;
export type PublishableStatus = (typeof PUBLISHABLE_STATUSES)[number];

export type ShowcaseMode = 'AUTO' | 'MANUAL';

export interface ShowcaseSettings {
  enabled: boolean;
  mode: ShowcaseMode;
  statuses: PublishableStatus[];
  maxItems: number;
  projectIds: string[];
}

export const DEFAULT_SHOWCASE: ShowcaseSettings = {
  enabled: true,
  mode: 'AUTO',
  statuses: ['APPROVED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED'],
  maxItems: 6,
  projectIds: [],
};

export const MAX_ITEMS_LIMIT = 24;
export const MAX_MANUAL_IDS = 24;

/** Libellés affichés au public (le statut technique reste celui du projet : un seul cycle de vie). */
export const PUBLIC_STATUS_LABEL: Record<string, string> = {
  PROPOSED: 'Proposé',
  UNDER_REVIEW: 'À l\'étude',
  MEMBER_APPROVAL_PENDING: 'Soumis au vote',
  APPROVED: 'Validé',
  IN_PROGRESS: 'En cours',
  ON_HOLD: 'En pause',
  COMPLETED: 'Terminé',
  CANCELLED: 'Annulé',
};

/** Ordre d'affichage : ce qui bouge d'abord, le terminé ensuite. */
const STATUS_RANK: Record<string, number> = {
  IN_PROGRESS: 0,
  APPROVED: 1,
  MEMBER_APPROVAL_PENDING: 2,
  UNDER_REVIEW: 3,
  PROPOSED: 4,
  ON_HOLD: 5,
  COMPLETED: 6,
  CANCELLED: 7,
};

export function statusRank(status: string): number {
  return STATUS_RANK[status] ?? 99;
}

function isPublishable(s: unknown): s is PublishableStatus {
  return typeof s === 'string' && (PUBLISHABLE_STATUSES as readonly string[]).includes(s);
}

/** Lit un réglage brut (JSON de la base ou corps de requête) : valeurs invalides → défauts, jamais d'erreur. */
export function resolveShowcaseSettings(raw: unknown): ShowcaseSettings {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const statuses = Array.isArray(o.statuses) ? Array.from(new Set(o.statuses.filter(isPublishable))) : null;
  const maxRaw = Number(o.maxItems);
  const ids = Array.isArray(o.projectIds)
    ? Array.from(new Set(o.projectIds.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length < 64)))
    : [];
  return {
    enabled: typeof o.enabled === 'boolean' ? o.enabled : DEFAULT_SHOWCASE.enabled,
    mode: o.mode === 'MANUAL' ? 'MANUAL' : 'AUTO',
    statuses: statuses && statuses.length > 0 ? statuses : [...DEFAULT_SHOWCASE.statuses],
    maxItems: Number.isFinite(maxRaw) ? Math.min(MAX_ITEMS_LIMIT, Math.max(1, Math.round(maxRaw))) : DEFAULT_SHOWCASE.maxItems,
    projectIds: ids.slice(0, MAX_MANUAL_IDS),
  };
}

/** Texte court d'une carte : le résumé, à défaut le début de la description (sans retours à la ligne). */
export function buildExcerpt(summary: string | null | undefined, description: string | null | undefined, max = 180): string {
  const base = (summary && summary.trim()) || (description && description.trim()) || '';
  const flat = base.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.\-–—]+$/, '')}…`;
}

export function sortForShowcase<T extends { status: string; updatedAt: Date }>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const r = statusRank(a.status) - statusRank(b.status);
    if (r !== 0) return r;
    return b.updatedAt.getTime() - a.updatedAt.getTime();
  });
}

/** Un projet est-il affiché pour ces réglages ? (même règle côté public et côté liste d'administration) */
export function isShownBy(
  settings: ShowcaseSettings,
  project: { id: string; status: string; archivedAt: Date | null; isPublicToMembers: boolean },
): boolean {
  if (!settings.enabled) return false;
  if (project.archivedAt || project.status === 'ARCHIVED') return false;
  if (!(settings.statuses as string[]).includes(project.status)) return false;
  return settings.mode === 'MANUAL' ? settings.projectIds.includes(project.id) : project.isPublicToMembers;
}
