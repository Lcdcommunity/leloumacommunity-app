// web/components/project-life/ProgressMini.tsx
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : mini-barre « Avancement » + jalons pour les cartes de liste
//   des projets, sous la comparaison prévu / réalisé. N'affiche rien tant que le projet n'a ni avancement ni jalon.
//
'use client';

import type { ProgressLite } from '../../lib/project-life-api';
import { Bar, LifeStyles } from './life-ui';

export function ProgressMini({ progress }: { progress?: ProgressLite }) {
  if (!progress || (progress.progressPercent === null && progress.milestonesTotal === 0)) return null;
  return (
    <div style={{ display: 'grid', gap: '.25rem', marginTop: '.5rem' }}>
      <LifeStyles />
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.5rem', fontSize: '.68rem', fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--fg-64748b,#64748B)' }}>
        <span>Avancement{progress.progressPercent !== null ? ` · ${progress.progressPercent} %` : ''}</span>
        {progress.milestonesTotal > 0 && (
          <span style={progress.milestonesLate > 0 ? { color: '#D97706' } : undefined}>
            {progress.milestonesDone}/{progress.milestonesTotal} jalons{progress.milestonesLate > 0 ? ` · ${progress.milestonesLate} en retard` : ''}
          </span>
        )}
      </div>
      {progress.progressPercent !== null && <Bar percent={progress.progressPercent} color={progress.progressPercent >= 100 ? '#059669' : '#2563EB'} />}
    </div>
  );
}
