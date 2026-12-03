// web/app/(protected)/super-admin/profile-completion/page.tsx
//
// v1.0 — 🆕 NOUVEAU : « Profils à compléter » du super admin — réglages de l'alerte du tableau de bord et du rappel
//   e-mail (fréquence, champs indispensables), statistiques par champ et par antenne, aperçu / test de l'e-mail.
//
'use client';

import React from 'react';
import { AppShell } from '../../../../components/layout/AppShell';
import { ProfileCompletionManager } from '../../../../components/profile-completion/ProfileCompletionManager';

export default function SuperAdminProfileCompletionPage() {
  return (
    <AppShell title="Profils à compléter">
      <ProfileCompletionManager />
    </AppShell>
  );
}
