// web/components/member/DashboardCarousel.tsx
//
// v2.0 — 🔥 REFONTE (photos « trop petites et en arrière-plan ») : l'affichage passe à la VITRINE DES PROJETS
//   (`components/project-gallery/`) : grande photo entière, vignettes, plein écran, journal d'avancement,
//   « Avant / Après ». Ce fichier ne fait plus que préparer les éléments ; les appels existants restent valables
//   (nouvelles options facultatives : `accent`, `onOpenProject`). Les actualités restent exclues (déjà affichées
//   dans « Informations récentes »).
// v1.1 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
'use client';

import { useMemo } from 'react';
import { projectPhotos, RawMedia } from '../../lib/project-showcase';
import { ProjectShowcase, ShowcaseAccent, ShowcaseItem } from '../project-gallery/ProjectShowcase';

// ─── Définitions strictes (Zéro 'any' pour ESLint) ───
export type CarouselAttachment = { file?: RawMedia | null };
export type CarouselPhoto = RawMedia;

export type CarouselProject = {
  id: string;
  title: string;
  summary?: string | null;
  description?: string | null;
  startsAt?: string | Date | null;
  createdAt?: string | Date | null;
  status?: string;
  coverImageFile?: CarouselPhoto | null;
  coverImageFileId?: string | null;
  locationText?: string | null;
  attachments?: CarouselAttachment[] | null;
  photos?: CarouselPhoto[] | null;
};

export type CarouselNews = {
  id: string;
  title: string;
  content?: string | null;
  publishedAt?: string | Date | null;
  createdAt?: string | Date | null;
  coverImageFile?: { url?: string | null } | null;
  coverImageFileId?: string | null;
};

export type CarouselEvent = {
  id: string;
  title: string;
  description?: string | null;
  startsAt?: string | Date | null;
  locationText?: string | null;
  coverImage?: { url?: string | null } | null;
  coverImageId?: string | null;
};

const MAX_ITEMS = 10;
const NO_PROJECTS: CarouselProject[] = [];
const NO_EVENTS: CarouselEvent[] = [];

const time = (item: ShowcaseItem) => (item.date ? new Date(item.date).getTime() || 0 : 0);

export function DashboardCarousel({
  projects = NO_PROJECTS,
  events = NO_EVENTS,
  accent = 'member',
  onOpenProject,
}: {
  projects?: CarouselProject[];
  /** Accepté pour compatibilité, non affiché ici. */
  news?: CarouselNews[];
  events?: CarouselEvent[];
  accent?: ShowcaseAccent;
  /** Ouvre la fiche du projet ; sans elle, le bouton « Voir le projet » n'apparaît pas. */
  onOpenProject?: (projectId: string) => void;
}) {
  const items = useMemo<ShowcaseItem[]>(() => {
    const fromProjects: ShowcaseItem[] = projects.map((p) => ({
      key: `proj-${p.id}`,
      id: p.id,
      kind: 'PROJECT',
      title: p.title,
      status: p.status,
      date: p.startsAt || p.createdAt,
      location: p.locationText,
      photos: projectPhotos(p),
    }));
    const fromEvents: ShowcaseItem[] = events.map((e) => ({
      key: `evt-${e.id}`,
      id: e.id,
      kind: 'EVENT',
      title: e.title,
      date: e.startsAt,
      location: e.locationText,
      photos: projectPhotos({ coverImageFile: e.coverImage, coverImageFileId: e.coverImageId }),
    }));
    return [...fromProjects, ...fromEvents].sort((a, b) => time(b) - time(a)).slice(0, MAX_ITEMS);
  }, [projects, events]);

  return <ProjectShowcase items={items} accent={accent} onOpenProject={onOpenProject} />;
}
