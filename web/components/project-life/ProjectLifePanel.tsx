// web/components/project-life/ProjectLifePanel.tsx
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : panneau « Vie du projet » de la fiche d'un projet, en onglets
//   (Avancement + journal · Jalons · Financeurs · Vote des membres). Il charge la synthèse une seule fois ; les
//   droits d'écriture viennent du SERVEUR (`permissions`) : aucun bouton d'écriture n'est affiché sans droit.
//   Utilisé par les 3 pages « Projets » (membre, admin d'antenne, super admin).
//
'use client';

import { useState } from 'react';
import { projectLifeApi } from '../../lib/project-life-api';
import { LifeStyles, useLoad } from './life-ui';
import { ProjectProgressCard } from './ProjectProgressCard';
import { ProjectJournalCard } from './ProjectJournalCard';
import { ProjectMilestonesCard } from './ProjectMilestonesCard';
import { ProjectFundingsCard } from './ProjectFundingsCard';
import { ProjectVotePanel } from './ProjectVotePanel';

type Role = 'MEMBER' | 'ANTENNA_ADMIN' | 'SUPER_ADMIN' | 'SYSTEM_ADMIN';
type Tab = 'progress' | 'milestones' | 'funding' | 'vote';

export function ProjectLifePanel({
  projectId,
  status,
  role,
  onChanged,
}: {
  projectId: string;
  status: string;
  role: Role;
  onChanged?: () => void;
}) {
  const [tab, setTab] = useState<Tab>('progress');
  const { data, error, reload } = useLoad(() => projectLifeApi.overview(projectId), projectId);

  const changed = () => { reload(); onChanged?.(); };
  const showVote = status === 'MEMBER_APPROVAL_PENDING' || role !== 'MEMBER';

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'progress', label: 'Avancement' },
    { id: 'milestones', label: 'Jalons' },
    { id: 'funding', label: 'Financeurs' },
    ...(showVote ? [{ id: 'vote' as Tab, label: '🗳️ Vote' }] : []),
  ];

  return (
    <section style={{ display: 'grid', gap: '.8rem', minWidth: 0 }} aria-label="Vie du projet">
      <LifeStyles />
      <div className="plf-tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className="plf-tab" onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'progress' && (
        <>
          {error && !data && <div className="plf-card plf-muted">{error}</div>}
          {!data && !error && <div className="plf-card plf-muted">Chargement de l&apos;avancement…</div>}
          {data && <ProjectProgressCard data={data} />}
          <ProjectJournalCard projectId={projectId} canWrite={data?.permissions.canWrite ?? false} onChanged={changed} />
        </>
      )}
      {tab === 'milestones' && <ProjectMilestonesCard projectId={projectId} canWrite={data?.permissions.canWrite ?? false} onChanged={changed} />}
      {tab === 'funding' && <ProjectFundingsCard projectId={projectId} onChanged={changed} />}
      {tab === 'vote' && showVote && <ProjectVotePanel projectId={projectId} role={role} onChanged={changed} />}
    </section>
  );
}
