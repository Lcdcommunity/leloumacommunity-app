// web/app/(protected)/super-admin/project-tracking/page.tsx
//
// v1.0 — 🆕 NOUVEAU : liste des projets suivis par fiches.
//   Composant partagé entre les 3 rôles (components/project-tracking) ; rôle « super-admin ».
//
'use client';

import { AppShell } from '@/components/layout/AppShell';
import { TrackingOverview } from '@/components/project-tracking/TrackingOverview';

export default function ProjectTrackingPage() {
  return (
    <AppShell title="Suivi de projets">
      <TrackingOverview role="super-admin" />
    </AppShell>
  );
}
