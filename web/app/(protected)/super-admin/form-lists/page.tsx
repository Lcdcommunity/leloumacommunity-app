// web/app/(protected)/super-admin/form-lists/page.tsx
//
// v1.0 — 🆕 NOUVEAU : page « Listes des formulaires » (Super Admin) : communes et villages d'origine, postes,
//   professions, pays proposés dans les formulaires de l'association.
//
'use client';

import { AppShell } from '@/components/layout/AppShell';
import { FormListsManager } from '@/components/form-lists/FormListsManager';

export default function SuperAdminFormListsPage() {
  return (
    <AppShell title="Listes des formulaires">
      <FormListsManager />
    </AppShell>
  );
}
