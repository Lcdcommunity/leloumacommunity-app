// web/app/(protected)/member/project-tracking/page.tsx
//
// v1.0 — 🆕 NOUVEAU : liste des projets suivis par fiches.
//   Composant partagé entre les 3 rôles (components/project-tracking) ; rôle « member ».
//
'use client';

import { AppShell } from '@/components/layout/AppShell';
import { TrackingOverview } from '@/components/project-tracking/TrackingOverview';

export default function ProjectTrackingPage() {
  return (
    <AppShell title="Suivi de projets">
      <TrackingOverview role="member" />
    </AppShell>
  );
}
