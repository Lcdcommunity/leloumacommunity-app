// web/components/projects/useProjectFinance.ts
//
// v1.0 — 🆕 NOUVEAU (audit des projets) : charge en UNE requête la synthèse financière (prévu / réalisé /
//   engagé) des projets affichés. Échec silencieux : l'écran retombe sur les montants de la fiche projet.
//   Chargement en chaîne de promesses (règle ESLint react-hooks/set-state-in-effect).
//
'use client';

import { useEffect, useState } from 'react';
import { projectFinanceApi } from '../../lib/project-finance-api';
import type { ProjectFinance } from '../../types/project';

export function useProjectFinance(ids: string[]): Record<string, ProjectFinance> {
  const [map, setMap] = useState<Record<string, ProjectFinance>>({});
  const key = ids.join(',');

  useEffect(() => {
    if (!key) return;
    let alive = true;
    void projectFinanceApi
      .summaries(key.split(','))
      .then((res) => { if (alive) setMap((prev) => ({ ...prev, ...res })); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [key]);

  return map;
}
