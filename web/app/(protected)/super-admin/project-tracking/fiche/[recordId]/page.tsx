// web/app/(protected)/super-admin/project-tracking/fiche/[recordId]/page.tsx
//
// v1.0 — 🆕 NOUVEAU : une fiche de suivi et sa frise de relevés.
//   Composant partagé entre les 3 rôles (components/project-tracking) ; rôle « super-admin ».
//
'use client';

import { useParams } from 'next/navigation';
import { AppShell } from '@/components/layout/AppShell';
import { TrackingRecordView } from '@/components/project-tracking/TrackingRecordView';

export default function ProjectTrackingRecordPage() {
  const { recordId } = useParams<{ recordId: string }>();
  return (
    <AppShell title="Fiche de suivi">
      <TrackingRecordView role="super-admin" recordId={recordId} />
    </AppShell>
  );
}
