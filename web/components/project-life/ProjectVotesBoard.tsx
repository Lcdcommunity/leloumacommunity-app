// web/components/project-life/ProjectVotesBoard.tsx
//
// v1.1 — 🆕 emplacement `toolbar` sous l'en-tête (réglage de visibilité des résultats, page du bureau).
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : tableau des votes de projets, partagé par la page membre
//   (« Votes des projets » : voter, voir le résultat) et la page du bureau (suivre, clôturer, appliquer la décision).
//   Cartes ombrées empilées (jamais de <table>), onglets En cours / Terminés, mobile d'abord.
//
'use client';

import { useState, type ReactNode } from 'react';
import { projectVotesApi, type ProjectVote } from '../../lib/project-votes-api';
import { LifeStyles, useLoad } from './life-ui';
import { ProjectVoteView } from './ProjectVoteView';

export function ProjectVotesBoard({ mode, toolbar }: { mode: 'member' | 'bureau'; toolbar?: ReactNode }) {
  const { data, error, reload } = useLoad<ProjectVote[]>(
    () => (mode === 'member' ? projectVotesApi.mine() : projectVotesApi.admin()),
    mode,
  );
  const [tab, setTab] = useState<'open' | 'done'>('open');

  const open = (data ?? []).filter((v) => v.status === 'OPEN');
  // « À traiter » (clos, décision à appliquer) est rangé avec les votes en cours pour le bureau.
  const toApply = (data ?? []).filter((v) => v.status === 'CLOSED');
  const done = (data ?? []).filter((v) => v.status === 'PUBLISHED' || v.status === 'CANCELLED');
  const current = mode === 'bureau' ? [...toApply, ...open] : open.concat(toApply);
  const list = tab === 'open' ? current : done;

  return (
    <div style={{ display: 'grid', gap: '.9rem', maxWidth: 760, margin: '0 auto', width: '100%' }}>
      <LifeStyles />
      <div>
        <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--fg-0f172a,#0F172A)' }}>🗳️ Votes des projets</h2>
        <p style={{ margin: '.25rem 0 0', fontSize: '.82rem', color: 'var(--fg-64748b,#64748B)', lineHeight: 1.5 }}>
          {mode === 'member'
            ? 'Les projets soumis à l’approbation des membres. Votre vote est anonyme et définitif.'
            : 'Suivez les votes, clôturez-les puis appliquez la décision au projet. Pour ouvrir un vote : fiche du projet, onglet « Vote ».'}
        </p>
      </div>

      {toolbar}

      <div className="plf-tabs" role="tablist">
        <button type="button" role="tab" className="plf-tab" aria-selected={tab === 'open'} onClick={() => setTab('open')}>
          {mode === 'bureau' ? 'En cours / à traiter' : 'En cours'} ({current.length})
        </button>
        <button type="button" role="tab" className="plf-tab" aria-selected={tab === 'done'} onClick={() => setTab('done')}>
          Terminés ({done.length})
        </button>
      </div>

      {error && !data && <div className="plf-card plf-muted">{error}</div>}
      {!data && !error && <div className="plf-card plf-muted">Chargement des votes…</div>}
      {data && list.length === 0 && (
        <div className="plf-card plf-muted">{tab === 'open' ? 'Aucun vote en cours pour le moment.' : 'Aucun vote terminé.'}</div>
      )}
      {list.map((v) => (
        <ProjectVoteView key={v.id} vote={v} isMember={mode === 'member'} isBureau={mode === 'bureau'} onChanged={reload} />
      ))}
    </div>
  );
}
