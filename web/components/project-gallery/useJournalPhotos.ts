// web/components/project-gallery/useJournalPhotos.ts
//
// v1.0 — 🆕 NOUVEAU (vitrine des projets) : photos du JOURNAL D'AVANCEMENT du projet affiché
//   (`GET /project-life/:id/journal`, route existante, droits vérifiés par le serveur). Chargées seulement quand
//   le projet est à l'écran, une fois par projet ; en cas d'échec la galerie garde les photos de la fiche.
//
'use client';

import { useEffect, useRef, useState } from 'react';
import { projectLifeApi } from '../../lib/project-life-api';
import { journalPhotos, ShowcasePhoto } from '../../lib/project-showcase';

const NONE: ShowcasePhoto[] = [];

export function useJournalPhotos(projectId: string | null): ShowcasePhoto[] {
  const [byProject, setByProject] = useState<Record<string, ShowcasePhoto[]>>({});
  const requested = useRef(new Set<string>());

  useEffect(() => {
    if (!projectId || requested.current.has(projectId)) return;
    requested.current.add(projectId);
    projectLifeApi
      .journal(projectId)
      .then((entries) => {
        const photos = journalPhotos(Array.isArray(entries) ? entries : []);
        setByProject((prev) => ({ ...prev, [projectId]: photos }));
      })
      .catch(() => {
        // Journal indisponible (projet non consultable, réseau) : rien à afficher en plus.
      });
  }, [projectId]);

  return (projectId && byProject[projectId]) || NONE;
}
