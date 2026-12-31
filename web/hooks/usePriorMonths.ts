// web/hooks/usePriorMonths.ts
//
// v1.0 — 🆕 Règle de rattrapage de l'association. null tant qu'elle n'est pas connue (ou illisible) :
//   l'option reste alors masquée, le paiement normal n'est jamais bloqué.
//
'use client';

import { useEffect, useState } from 'react';
import { priorMonthsApi, type PriorMonthsSettings } from '../lib/prior-months-api';

export function usePriorMonths(): PriorMonthsSettings | null {
  const [rule, setRule] = useState<PriorMonthsSettings | null>(null);

  useEffect(() => {
    let alive = true;
    priorMonthsApi.get().then((r) => { if (alive) setRule(r); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  return rule;
}
