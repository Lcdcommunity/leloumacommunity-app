// web/lib/showcase-api.ts
//
// v1.0 — 🆕 NOUVEAU : client des routes du module backend `public-showcase` (vitrine publique des projets).
//   Chaque route existe côté API :
//   GET /public/projects?domain=&code= (public) · GET /showcase/admin · PUT /showcase/settings ·
//   PATCH /showcase/projects/:projectId  (les trois dernières : SUPER_ADMIN).
//
import { http } from './http';

export interface ShowcaseItem {
  id: string;
  title: string;
  excerpt: string;
  status: string;
  statusLabel: string;
  location: string | null;
  coverImageUrl: string | null;
  progressPercent: number | null;
  startDate: string | null;
  endDate: string | null;
}

export interface PublicShowcase {
  enabled: boolean;
  total: number;
  items: ShowcaseItem[];
}

export type ShowcaseMode = 'AUTO' | 'MANUAL';

export interface ShowcaseSettings {
  enabled: boolean;
  mode: ShowcaseMode;
  statuses: string[];
  maxItems: number;
  projectIds: string[];
}

export interface ShowcaseAdminProject {
  id: string;
  title: string;
  status: string;
  statusLabel: string;
  excerpt: string;
  location: string | null;
  coverImageUrl: string | null;
  isPublicToMembers: boolean;
  updatedAt: string;
  /** Affiché en ce moment sur la page d'accueil (selon les réglages). */
  shown: boolean;
  /** Coché pour le mode manuel. */
  selected: boolean;
}

export interface ShowcaseAdminView {
  settings: ShowcaseSettings;
  statuses: Array<{ value: string; label: string }>;
  projects: ShowcaseAdminProject[];
}

export const showcasePublicApi = {
  list: (domain?: string, code?: string) => {
    const params = new URLSearchParams();
    if (domain) params.append('domain', domain.toLowerCase().replace(/^www\./, '').trim());
    if (code) params.append('code', code);
    return http<PublicShowcase>(`/public/projects?${params.toString()}`, { auth: false });
  },
};

export const showcaseAdminApi = {
  load: () => http<ShowcaseAdminView>('/showcase/admin'),
  saveSettings: (body: Partial<Omit<ShowcaseSettings, 'projectIds'>>) =>
    http<ShowcaseAdminView>('/showcase/settings', { method: 'PUT', body }),
  setSelected: (projectId: string, selected: boolean) =>
    http<ShowcaseAdminView>(`/showcase/projects/${encodeURIComponent(projectId)}`, { method: 'PATCH', body: { selected } }),
};
