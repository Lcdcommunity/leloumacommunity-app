// web/app/(protected)/super-admin/project-tracking/templates/page.tsx
//
// v1.0 — 🆕 NOUVEAU : gestion des modèles de fiche (réservé au super administrateur).
//   Composant partagé entre les 3 rôles (components/project-tracking) ; rôle « super-admin ».
//
'use client';

import { AppShell } from '@/components/layout/AppShell';
import { TemplateManager } from '@/components/project-tracking/TemplateManager';

export default function ProjectTrackingTemplatesPage() {
  return (
    <AppShell title="Modèles de fiche">
      <TemplateManager />
    </AppShell>
  );
}
