// web/app/(protected)/super-admin/emblem/page.tsx
//
// v1.0 — 🆕 NOUVEAU : page « Emblème & drapeau » (Super Admin) : drapeau, couleurs ou image de l'association.
//
'use client';

import { AppShell } from '@/components/layout/AppShell';
import { EmblemManager } from '@/components/emblem/EmblemManager';

export default function SuperAdminEmblemPage() {
  return (
    <AppShell title="Emblème & drapeau">
      <EmblemManager />
    </AppShell>
  );
}
