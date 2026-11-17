// web/app/(protected)/super-admin/project-votes/page.tsx
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : page « Votes des projets » du bureau (Super Admin) : suivi des
//   votes, clôture, application de la décision au projet. Composant partagé avec la page membre.
//
'use client';

import { AppShell } from '@/components/layout/AppShell';
import { ProjectVotesBoard } from '@/components/project-life/ProjectVotesBoard';

export default function SuperAdminProjectVotesPage() {
  return (
    <AppShell title="Votes des projets">
      <ProjectVotesBoard mode="bureau" />
    </AppShell>
  );
}
