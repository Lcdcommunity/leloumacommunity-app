// web/hooks/useFormLists.ts
//
// v1.0 — 🆕 NOUVEAU : listes des formulaires de l'association connectée (cache 60 s partagé entre les écrans).
//
'use client';

import { useCallback, useEffect, useState } from 'react';
import { loadFormLists, peekFormLists, type FormListCode, type FormLists } from '../lib/form-lists-api';

export type FormListsStatus = 'loading' | 'ready' | 'error';

export function useFormLists() {
  const [state, setState] = useState<{ lists: FormLists | null; status: FormListsStatus }>(() => {
    const lists = peekFormLists();
    return { lists, status: lists ? 'ready' : 'loading' };
  });

  useEffect(() => {
    let off = false;
    loadFormLists()
      .then((lists) => { if (!off) setState({ lists, status: 'ready' }); })
      // En cas d'échec, les champs basculent en saisie libre : un formulaire n'est jamais bloqué.
      .catch(() => { if (!off) setState({ lists: null, status: 'error' }); });
    return () => { off = true; };
  }, []);

  /** Libellé personnalisé par le super admin, sinon celui prévu par l'écran. */
  const labelOf = useCallback(
    (code: FormListCode, fallback: string) => state.lists?.[code]?.label || fallback,
    [state.lists],
  );

  return { ...state, labelOf };
}
