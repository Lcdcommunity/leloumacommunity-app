// web/app/(protected)/super-admin/late-reminders/page.tsx
//
// v1.0 — 🆕 NOUVEAU : « Relances de retard » du super admin — réglages de la relance push hebdomadaire des membres en
//   retard de cotisation + envoi manuel filtré (antennes, nom, prénom, e-mail, téléphone).
//
'use client';

import React from 'react';
import { AppShell } from '../../../../components/layout/AppShell';
import { LateRemindersManager } from '../../../../components/late-reminders/LateRemindersManager';

export default function SuperAdminLateRemindersPage() {
  return (
    <AppShell title="Relances de retard">
      <LateRemindersManager />
    </AppShell>
  );
}
