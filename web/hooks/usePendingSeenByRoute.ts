// web/hooks/usePendingSeenByRoute.ts
//
// v1.0 — 🆕 NOUVEAU : visiter la page cible d'une carte du bandeau « Actions requises » (via le menu, un lien, la barre
//   mobile…) la marque comme consultée — pas seulement le clic sur la carte. Monté une fois dans AppShell.
//   Voir lib/pending-seen.ts.
//
'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { markPathSeen } from '../lib/pending-seen';

export function usePendingSeenByRoute(): void {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname) markPathSeen(pathname);
  }, [pathname]);
}
