// web/components/projects/ProjectStatusActions.tsx
//
// v1.0 — 🆕 NOUVEAU (audit des projets) : actions de cycle de vie d'un projet (valider, lancer, suspendre,
//   terminer, annuler, archiver…) — uniquement les transitions autorisées depuis le statut courant, avec un
//   commentaire facultatif (envoyé en notification au créateur). Le serveur reste l'autorité (409 si interdit).
//   Autonome : styles `psa-`, boutons ombrés, thème sombre via variables CSS, mobile d'abord.
//
'use client';

import { useState } from 'react';
import { projectFinanceApi } from '../../lib/project-finance-api';
import type { ProjectStatus } from '../../types/project';
import { PROJECT_NEXT_STATUSES, projectStatusStyle } from './project-status';

const ACTION_LABEL: Partial<Record<ProjectStatus, string>> = {
  UNDER_REVIEW: 'Soumettre à validation',
  MEMBER_APPROVAL_PENDING: 'Soumettre au vote des membres',
  APPROVED: 'Valider le projet',
  IN_PROGRESS: 'Lancer / reprendre',
  ON_HOLD: 'Suspendre',
  COMPLETED: 'Marquer terminé',
  CANCELLED: 'Annuler le projet',
  ARCHIVED: 'Archiver',
  PROPOSED: 'Repasser en brouillon',
};

export function ProjectStatusActions({
  projectId,
  status,
  role,
  onDone,
}: {
  projectId: string;
  status: ProjectStatus;
  /** Un admin d'antenne ne valide pas un projet « à valider » (décision du bureau). */
  role: 'SUPER_ADMIN' | 'SYSTEM_ADMIN' | 'ANTENNA_ADMIN';
  onDone: (newStatus: ProjectStatus) => void;
}) {
  const [target, setTarget] = useState<ProjectStatus | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const blocked = role === 'ANTENNA_ADMIN' && status === 'UNDER_REVIEW';
  const next = PROJECT_NEXT_STATUSES[status] ?? [];
  if (next.length === 0) return null;

  const confirm = () => {
    if (!target) return;
    setBusy(true);
    setError(null);
    void projectFinanceApi
      .changeStatus(projectId, target, comment.trim() || undefined)
      .then(() => { const t = target; setTarget(null); setComment(''); onDone(t); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Changement impossible.'))
      .finally(() => setBusy(false));
  };

  return (
    <div className="psa-box">
      <style>{`
        .psa-box { background: var(--bg-ffffff, #fff); border: 1px solid var(--bd-e2e8f0, #E2E8F0); border-radius: 18px; padding: 1rem; box-shadow: 0 6px 22px rgba(15,23,42,.06); display: grid; gap: .7rem; }
        .psa-title { font-weight: 800; font-size: .9rem; color: var(--fg-0f172a, #0F172A); }
        .psa-sub { font-size: .76rem; color: var(--fg-64748b, #64748B); line-height: 1.5; }
        .psa-row { display: flex; flex-wrap: wrap; gap: .5rem; }
        .psa-btn { font: inherit; font-size: .78rem; font-weight: 800; border-radius: 12px; padding: .55rem .9rem; border: 1px solid; cursor: pointer; background: var(--bg-ffffff, #fff); box-shadow: 0 3px 10px rgba(15,23,42,.08); transition: transform .15s ease; }
        .psa-btn:hover:not(:disabled) { transform: translateY(-1px); }
        .psa-btn:disabled { opacity: .55; cursor: not-allowed; }
        .psa-area { width: 100%; box-sizing: border-box; min-height: 70px; padding: .6rem .75rem; border-radius: 12px; border: 1.5px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-ffffff, #fff); color: var(--fg-0f172a, #0F172A); font: inherit; font-size: .85rem; resize: vertical; }
        .psa-err { color: #DC2626; font-size: .78rem; font-weight: 600; }
        .psa-warn { background: var(--bgc-fef3c7, #FFFBEB); color: #92400E; border: 1px solid #FDE68A; border-radius: 12px; padding: .6rem .75rem; font-size: .78rem; font-weight: 600; }
      `}</style>
      <div className="psa-title">Cycle de vie du projet</div>

      {blocked ? (
        <div className="psa-warn">Ce projet attend la validation du bureau (Super Admin). Vous serez notifié de la décision.</div>
      ) : (
        <>
          <div className="psa-sub">Statut actuel : <b>{projectStatusStyle(status).label}</b>. Choisissez la prochaine étape.</div>
          <div className="psa-row">
            {next.map((s) => {
              const st = projectStatusStyle(s);
              return (
                <button key={s} className="psa-btn" style={{ color: st.color, borderColor: st.border }} disabled={busy} onClick={() => { setTarget(s); setError(null); }}>
                  {ACTION_LABEL[s] ?? st.label}
                </button>
              );
            })}
          </div>
          {target && (
            <>
              <div className="psa-sub">Passer à « <b>{projectStatusStyle(target).label}</b> » — commentaire facultatif (envoyé au créateur du projet) :</div>
              <textarea className="psa-area" value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} placeholder="Ex. dossier complet, budget à préciser…" />
              <div className="psa-row">
                <button className="psa-btn" style={{ color: '#fff', background: '#2563EB', borderColor: '#2563EB' }} disabled={busy} onClick={confirm}>{busy ? '…' : 'Confirmer'}</button>
                <button className="psa-btn" style={{ color: 'var(--fg-475569, #475569)', borderColor: 'var(--bd-e2e8f0, #E2E8F0)' }} disabled={busy} onClick={() => setTarget(null)}>Annuler</button>
              </div>
            </>
          )}
          {error && <div className="psa-err" role="alert">{error}</div>}
        </>
      )}
    </div>
  );
}
