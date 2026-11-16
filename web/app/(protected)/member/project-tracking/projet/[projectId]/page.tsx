// web/app/(protected)/member/project-tracking/projet/[projectId]/page.tsx
//
// v1.0 — 🆕 NOUVEAU : tableau de bord d'un projet suivi et liste de ses fiches.
//   Composant partagé entre les 3 rôles (components/project-tracking) ; rôle « member ».
//
'use client';

import { useParams } from 'next/navigation';
import { AppShell } from '@/components/layout/AppShell';
import { TrackingProjectView } from '@/components/project-tracking/TrackingProjectView';

export default function ProjectTrackingProjectPage() {
  const { projectId } = useParams<{ projectId: string }>();
  return (
    <AppShell title="Suivi de projet">
      <TrackingProjectView role="member" projectId={projectId} />
    </AppShell>
  );
}
