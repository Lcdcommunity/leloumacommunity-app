// web/app/(protected)/member/projects/projection/page.tsx
//
// v1.1 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
'use client';

import { AppShell } from '../../../../../components/layout/AppShell';
import { ProjectionForm } from '../../../../../components/admin/ProjectionForm';

export default function MemberProjectionPage() {
  return (
    <AppShell title="Simulation financière">
      <div style={{ padding: 'clamp(1rem,3vw,2rem)', maxWidth: 1100, margin: '0 auto' }}>
        <div style={{ marginBottom: '1.5rem' }}>
          <div style={{ fontSize: '.65rem', fontWeight: 900, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--fg-0f766e, #0F766E)', marginBottom: '.35rem', display: 'flex', alignItems: 'center', gap: '.4rem' }}>
            <span style={{ width: 6, height: 6, background: 'var(--bg-14b8a6, #14B8A6)', borderRadius: '50%', display: 'inline-block' }} />
            Espace membre
          </div>
          <h1 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: 'clamp(1.4rem,4vw,2rem)', fontWeight: 700, color: 'var(--fg-111827, #111827)', letterSpacing: '-.02em', lineHeight: 1.15, margin: 0 }}>
            Simulation financière
          </h1>
          <p style={{ fontSize: '.85rem', color: 'var(--fg-6b7280, #6B7280)', marginTop: '.35rem' }}>
            Visualisez la capacité de collecte de l&apos;antenne selon différents scénarios.
          </p>
        </div>
        <ProjectionForm />
      </div>
    </AppShell>
  );
}