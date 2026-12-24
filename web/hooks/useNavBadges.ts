// web/hooks/useNavBadges.ts
// v1.0 — 🆕 NOUVEAU : badges partagés par tous les menus (voir lib/nav-badges.ts).
'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { getServerSnapshot, getSnapshot, refreshNavBadges, subscribe, type NavBadges } from '../lib/nav-badges';

export function useNavBadges(): NavBadges {
  const pathname = usePathname();
  const data = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  useEffect(() => {
    refreshNavBadges();
  }, [pathname]);
  return data;
}
