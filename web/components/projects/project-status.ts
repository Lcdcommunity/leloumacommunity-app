// web/components/projects/project-status.ts
//
// v1.0 — 🆕 NOUVEAU (audit des projets) : configuration UNIQUE des 9 statuts de projet (libellé, couleurs,
//   transitions proposées). Avant : chaque écran redéfinissait 4 statuts seulement — « À valider », « Suspendu »,
//   « Annulé », « Archivé »… s'affichaient « Brouillon » et disparaissaient des filtres et des formulaires.
//   Les transitions reflètent backend/src/modules/project-finance/projects-policy.ts (le serveur reste l'autorité).
//
import type { ProjectStatus } from '../../types/project';

export interface ProjectStatusStyle {
  label: string;
  color: string;
  bg: string;
  border: string;
  bar: string;
}

export const PROJECT_STATUS_CONFIG: Record<ProjectStatus, ProjectStatusStyle> = {
  PROPOSED:                { label: 'Brouillon',        color: 'var(--fg-6b7280, #6B7280)', bg: 'var(--bg-f3f4f6, #F3F4F6)', border: 'var(--bd-e5e7eb, #E5E7EB)', bar: '#9CA3AF' },
  UNDER_REVIEW:            { label: 'À valider',        color: 'var(--fg-b45309, #B45309)', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)', bar: '#F59E0B' },
  MEMBER_APPROVAL_PENDING: { label: 'Vote des membres', color: 'var(--fg-1d4ed8, #1D4ED8)', bg: 'var(--bg-eff6ff, #EFF6FF)', border: 'var(--bd-bfdbfe, #BFDBFE)', bar: '#60A5FA' },
  APPROVED:                { label: 'Approuvé',         color: 'var(--fg-2563eb, #2563EB)', bg: 'var(--bg-eff6ff, #EFF6FF)', border: 'var(--bd-bfdbfe, #BFDBFE)', bar: '#3B82F6' },
  IN_PROGRESS:             { label: 'En cours',         color: 'var(--fg-059669, #059669)', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)', bar: '#10B981' },
  ON_HOLD:                 { label: 'Suspendu',         color: 'var(--fg-c2410c, #C2410C)', bg: 'var(--bg-fff7ed, #FFF7ED)', border: 'var(--bd-fed7aa, #FED7AA)', bar: '#FB923C' },
  COMPLETED:               { label: 'Terminé',          color: 'var(--fg-7c3aed, #7C3AED)', bg: 'var(--bg-f5f3ff, #F5F3FF)', border: 'var(--bd-ddd6fe, #DDD6FE)', bar: '#8B5CF6' },
  CANCELLED:               { label: 'Annulé',           color: 'var(--fg-dc2626, #DC2626)', bg: 'var(--bg-fef2f2, #FEF2F2)', border: 'var(--bd-fecaca, #FECACA)', bar: '#F87171' },
  ARCHIVED:                { label: 'Archivé',          color: 'var(--fg-475569, #475569)', bg: 'var(--bg-f1f5f9, #F1F5F9)', border: 'var(--bd-cbd5e1, #CBD5E1)', bar: '#94A3B8' },
};

export const ALL_PROJECT_STATUSES = Object.keys(PROJECT_STATUS_CONFIG) as ProjectStatus[];

export function projectStatusStyle(status: string): ProjectStatusStyle {
  return PROJECT_STATUS_CONFIG[status as ProjectStatus] ?? { ...PROJECT_STATUS_CONFIG.PROPOSED, label: status };
}

/** Transitions autorisées (miroir du serveur). */
export const PROJECT_NEXT_STATUSES: Record<ProjectStatus, ProjectStatus[]> = {
  PROPOSED: ['UNDER_REVIEW', 'MEMBER_APPROVAL_PENDING', 'APPROVED', 'CANCELLED'],
  UNDER_REVIEW: ['PROPOSED', 'MEMBER_APPROVAL_PENDING', 'APPROVED', 'CANCELLED'],
  MEMBER_APPROVAL_PENDING: ['UNDER_REVIEW', 'APPROVED', 'CANCELLED'],
  APPROVED: ['IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['APPROVED', 'ON_HOLD', 'COMPLETED', 'CANCELLED'],
  ON_HOLD: ['APPROVED', 'IN_PROGRESS', 'CANCELLED'],
  COMPLETED: ['IN_PROGRESS', 'ARCHIVED'],
  CANCELLED: ['PROPOSED', 'ARCHIVED'],
  ARCHIVED: [],
};

/** Options d'un filtre de liste (« Tous » + les 9 statuts). */
export const PROJECT_STATUS_FILTER_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Tous les statuts' },
  ...ALL_PROJECT_STATUSES.map((s) => ({ value: s, label: PROJECT_STATUS_CONFIG[s].label })),
];

/** Options d'un formulaire d'édition : le statut courant + ses transitions autorisées (création : brouillon / à valider / approuvé). */
export function projectStatusFormOptions(current?: ProjectStatus | null): { value: ProjectStatus; label: string }[] {
  const list: ProjectStatus[] = current
    ? [current, ...PROJECT_NEXT_STATUSES[current]]
    : ['PROPOSED', 'UNDER_REVIEW', 'APPROVED'];
  return list.map((s) => ({ value: s, label: PROJECT_STATUS_CONFIG[s].label }));
}
