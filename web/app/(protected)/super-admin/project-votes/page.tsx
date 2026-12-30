// web/app/(protected)/super-admin/project-votes/page.tsx
// v1.1 — 🆕 réglage « résultats en direct ou à la clôture ».
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : page « Votes des projets » du bureau (Super Admin) : suivi des
//   votes, clôture, application de la décision au projet. Composant partagé avec la page membre.
//
'use client';

import { AppShell } from '@/components/layout/AppShell';
import { ResultsVisibilityCard } from '@/components/elections/ResultsVisibilityCard';
import { ProjectVotesBoard } from '@/components/project-life/ProjectVotesBoard';

export default function SuperAdminProjectVotesPage() {
  return (
    <AppShell title="Votes des projets">
      <ProjectVotesBoard mode="bureau" toolbar={<ResultsVisibilityCard scope="projects" />} />
    </AppShell>
  );
}
