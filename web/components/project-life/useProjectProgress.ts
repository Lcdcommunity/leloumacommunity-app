// web/components/project-life/useProjectProgress.ts
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : charge l'avancement (%) et les jalons de plusieurs projets en
//   UNE requête (`GET /project-life/progress?ids=`) pour les cartes de liste. Échec silencieux : la liste reste
//   utilisable sans barre d'avancement. Chaîne de promesses (règle ESLint `react-hooks/set-state-in-effect`).
//
'use client';

import { useEffect, useState } from 'react';
import { projectLifeApi, type ProgressLite } from '../../lib/project-life-api';

export function useProjectProgress(ids: string[]): Record<string, ProgressLite> {
  const [map, setMap] = useState<Record<string, ProgressLite>>({});
  const key = ids.join(',');

  useEffect(() => {
    if (!key) return;
    let alive = true;
    void projectLifeApi
      .progress(key.split(','))
      .then((m) => { if (alive) setMap(m); })
      .catch(() => { /* la liste reste affichable sans avancement */ });
    return () => { alive = false; };
  }, [key]);

  return map;
}
