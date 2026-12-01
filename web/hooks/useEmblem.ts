// web/hooks/useEmblem.ts
//
// v1.0 — 🆕 NOUVEAU : emblème de l'association connectée, partagé entre les écrans (null tant qu'il est inconnu).
//
'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { loadEmblem, peekEmblem, subscribeEmblem, type Emblem } from '../lib/emblem-api';

const onServer = (): Emblem | null => null;

export function useEmblem(): Emblem | null {
  const emblem = useSyncExternalStore(subscribeEmblem, peekEmblem, onServer);
  useEffect(() => { void loadEmblem(); }, []);
  return emblem;
}
