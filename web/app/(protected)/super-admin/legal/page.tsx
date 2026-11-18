// web/app/(protected)/super-admin/legal/page.tsx
//
// v1.0 — 🆕 NOUVEAU : « Mentions légales » du super admin — renseigne les informations de SON association
//   (siège, déclaration, contact, représentant) et ses sections libres (mission, gouvernance…). Le reste
//   du texte (hébergeurs, crédit du développeur, sécurité, RGPD) est géré par la plateforme.
//
'use client';

import React from 'react';
import { AppShell } from '../../../../components/layout/AppShell';
import { LegalProfileManager } from '../../../../components/legal/LegalProfileManager';
import { legalSuperAdminApi } from '../../../../lib/legal-api';

const API = {
  load: () => legalSuperAdminApi.current(),
  save: (body: Record<string, unknown>) => legalSuperAdminApi.save(body),
  preview: (body: Record<string, unknown>) => legalSuperAdminApi.preview(body),
};

export default function SuperAdminLegalPage() {
  return (
    <AppShell title="Mentions légales">
      <LegalProfileManager
        api={API}
        intro="Ces informations alimentent les pages publiques « Mentions légales » et « Politique de confidentialité » que vos futurs adhérents acceptent à l'inscription."
      />
    </AppShell>
  );
}
