// web/app/(protected)/super-admin/landing-projects/page.tsx
//
// v1.0 — 🆕 NOUVEAU : « Vitrine publique » du super admin — choisit les projets de SON association affichés
//   sur la page d'accueil et fait évoluer leurs statuts (Proposé → Validé → En cours → Terminé…).
//
'use client';

import React from 'react';
import { AppShell } from '../../../../components/layout/AppShell';
import { ShowcaseManager } from '../../../../components/showcase/ShowcaseManager';

export default function SuperAdminLandingProjectsPage() {
  return (
    <AppShell title="Vitrine publique">
      <ShowcaseManager />
    </AppShell>
  );
}
