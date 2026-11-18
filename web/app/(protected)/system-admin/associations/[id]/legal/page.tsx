// web/app/(protected)/system-admin/associations/[id]/legal/page.tsx
//
// v1.0 — 🆕 NOUVEAU : mentions légales d'une association vue par le Grand Chef (complète ou corrige le
//   profil légal d'une instance, y compris celles créées avant cette fonctionnalité).
//
'use client';

import React, { useMemo } from 'react';
import { useParams } from 'next/navigation';
import { AppShell } from '../../../../../../components/layout/AppShell';
import { LegalProfileManager } from '../../../../../../components/legal/LegalProfileManager';
import { legalSystemAdminApi } from '../../../../../../lib/legal-api';

export default function SystemAdminAssociationLegalPage() {
  const { id } = useParams<{ id: string }>();
  const api = useMemo(
    () => ({
      load: () => legalSystemAdminApi.get(id),
      save: (body: Record<string, unknown>) => legalSystemAdminApi.save(id, body),
      preview: (body: Record<string, unknown>) => legalSystemAdminApi.preview({ associationId: id, profile: body }),
    }),
    [id],
  );
  return (
    <AppShell title="Mentions légales de l'association">
      <LegalProfileManager
        api={api}
        intro="Variables et sections libres de cette association. Le bloc plateforme (hébergeurs, crédit, sécurité, RGPD) se modifie une seule fois dans le modèle et s'applique à toutes."
      />
    </AppShell>
  );
}
