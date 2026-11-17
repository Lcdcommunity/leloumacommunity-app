// web/components/project-life/ProjectMilestonesCard.tsx
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : JALONS d'un projet — frise d'étapes datées (atteint / à venir /
//   en retard). Tout le monde lit ; l'équipe (`canWrite`) ajoute, marque atteint / rouvre, supprime.
//
'use client';

import { useState } from 'react';
import { projectLifeApi, type Milestone } from '../../lib/project-life-api';
import { formatDate } from '../../lib/format';
import { Bar, errMsg, LifeStyles, useLoad } from './life-ui';

const STATE: Record<string, { label: string; color: string; bg: string; dot: string }> = {
  DONE: { label: 'Atteint', color: '#059669', bg: 'rgba(16,185,129,.12)', dot: '#059669' },
  LATE: { label: 'En retard', color: '#DC2626', bg: 'rgba(220,38,38,.10)', dot: '#DC2626' },
  UPCOMING: { label: 'À venir', color: '#2563EB', bg: 'rgba(37,99,235,.09)', dot: '#2563EB' },
  UNDATED: { label: 'Sans date', color: '#64748B', bg: 'rgba(100,116,139,.12)', dot: '#94A3B8' },
};

export function ProjectMilestonesCard({
  projectId,
  canWrite = false,
  onChanged,
}: {
  projectId: string;
  canWrite?: boolean;
  onChanged?: () => void;
}) {
  const { data, error, reload } = useLoad(() => projectLifeApi.milestones(projectId), projectId);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const run = (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setActionError(null);
    void fn()
      .then(() => { after?.(); reload(); onChanged?.(); })
      .catch((e: unknown) => setActionError(errMsg(e)))
      .finally(() => setBusy(false));
  };

  const add = () => {
    if (!title.trim()) { setActionError('Donnez un titre au jalon.'); return; }
    run(
      () => projectLifeApi.createMilestone(projectId, { title: title.trim(), dueDate: dueDate || null }),
      () => { setTitle(''); setDueDate(''); },
    );
  };

  const done = data ? data.filter((m) => m.completedAt).length : 0;

  return (
    <div className="plf-card">
      <LifeStyles />
      <div className="plf-head">
        <span className="plf-title">Jalons</span>
        {data && data.length > 0 && <span className="plf-chip" style={{ color: '#059669', background: 'rgba(16,185,129,.12)' }}>{done} / {data.length} atteints</span>}
      </div>
      {data && data.length > 0 && <Bar percent={(done / data.length) * 100} color="#059669" />}

      {error && !data && <div className="plf-muted">{error}</div>}
      {!data && !error && <div className="plf-muted">Chargement des jalons…</div>}
      {data && data.length === 0 && <div className="plf-muted">Aucun jalon défini.</div>}

      {data && data.length > 0 && (
        <div className="plf-list">
          {data.map((m: Milestone) => {
            const st = STATE[m.state] ?? STATE.UNDATED;
            return (
              <div key={m.id} className="plf-row" style={{ borderLeft: `4px solid ${st.dot}` }}>
                <div className="plf-row-main">
                  <div className="plf-row-title" style={m.completedAt ? { textDecoration: 'line-through', opacity: 0.7 } : undefined}>{m.title}</div>
                  <div className="plf-row-sub">
                    {m.dueDate ? `Échéance ${formatDate(m.dueDate)}` : 'Sans échéance'}
                    {m.completedAt ? ` · atteint le ${formatDate(m.completedAt)}` : ''}
                  </div>
                </div>
                <span className="plf-chip" style={{ color: st.color, background: st.bg }}>{st.label}</span>
                {canWrite && (
                  <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
                    {m.completedAt ? (
                      <button type="button" className="plf-btn" disabled={busy} onClick={() => run(() => projectLifeApi.reopenMilestone(m.id))}>Rouvrir</button>
                    ) : (
                      <button type="button" className="plf-btn good" disabled={busy} onClick={() => run(() => projectLifeApi.completeMilestone(m.id))}>Atteint ✓</button>
                    )}
                    <button
                      type="button"
                      className="plf-btn bad"
                      disabled={busy}
                      onClick={() => { if (window.confirm(`Supprimer le jalon « ${m.title} » ?`)) run(() => projectLifeApi.deleteMilestone(m.id)); }}
                    >
                      Supprimer
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {canWrite && (
        <div className="plf-form">
          <div className="plf-grid2">
            <label className="plf-label">Nouveau jalon
              <input className="plf-input" placeholder="Ex. Achat des plants" maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <label className="plf-label">Échéance
              <input className="plf-input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </label>
          </div>
          <div><button type="button" className="plf-btn primary" disabled={busy} onClick={add}>+ Ajouter le jalon</button></div>
        </div>
      )}
      {actionError && <div className="plf-err">{actionError}</div>}
    </div>
  );
}
