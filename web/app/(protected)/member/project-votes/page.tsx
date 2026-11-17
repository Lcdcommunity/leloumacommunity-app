// web/app/(protected)/member/project-votes/page.tsx
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : page « Votes des projets » du membre (voter pour / contre /
//   abstention sur les projets « À valider par les membres », voir les résultats). Composant partagé avec le bureau.
//
'use client';

import { AppShell } from '@/components/layout/AppShell';
import { ProjectVotesBoard } from '@/components/project-life/ProjectVotesBoard';

export default function MemberProjectVotesPage() {
  return (
    <AppShell title="Votes des projets">
      <ProjectVotesBoard mode="member" />
    </AppShell>
  );
}
