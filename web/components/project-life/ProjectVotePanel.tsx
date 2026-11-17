// web/components/project-life/ProjectVotePanel.tsx
//
// v1.1 — 🆕 AJOUT : choix de la condition « à jour de cotisation » à l'ouverture du vote (réglage de l'association par défaut).//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : panneau « Vote des membres » de la fiche d'un projet.
//   Le bureau ouvre le vote (durée, quorum, seuil d'approbation, abstention) quand le projet est « À valider par
//   les membres », suit le décompte, clôt et applique la décision ; les membres votent depuis la même carte.
//
'use client';

import { useState } from 'react';
import { projectVotesApi } from '../../lib/project-votes-api';
import { errMsg, LifeStyles, useLoad } from './life-ui';
import { ProjectVoteView } from './ProjectVoteView';

export function ProjectVotePanel({
  projectId,
  role,
  onChanged,
}: {
  projectId: string;
  role: 'MEMBER' | 'ANTENNA_ADMIN' | 'SUPER_ADMIN' | 'SYSTEM_ADMIN';
  onChanged?: () => void;
}) {
  const { data, error, reload } = useLoad(() => projectVotesApi.forProject(projectId), projectId);
  const [days, setDays] = useState('7');
  const [quorum, setQuorum] = useState('');
  const [approval, setApproval] = useState('');
  const [abstain, setAbstain] = useState(true);
  const [late, setLate] = useState('default');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const isBureau = role === 'SUPER_ADMIN' || role === 'SYSTEM_ADMIN';
  const changed = () => { reload(); onChanged?.(); };

  if (error && !data) return <div className="plf-card plf-muted"><LifeStyles />{error}</div>;
  if (!data) return <div className="plf-card plf-muted"><LifeStyles />Chargement du vote…</div>;

  const open = () => {
    setBusy(true);
    setFormError(null);
    void projectVotesApi
      .open(projectId, {
        durationDays: Number(days) || 7,
        quorumPercent: quorum.trim() ? Number(quorum) : undefined,
        approvalPercent: approval.trim() ? Number(approval) : undefined,
        allowAbstain: abstain,
        maxLateMonths: late === 'default' ? undefined : late === 'none' ? null : Number(late),
      })
      .then(changed)
      .catch((e: unknown) => setFormError(errMsg(e)))
      .finally(() => setBusy(false));
  };

  return (
    <div style={{ display: 'grid', gap: '.8rem' }}>
      <LifeStyles />
      {data.session && <ProjectVoteView vote={data.session} isBureau={isBureau} isMember={role === 'MEMBER'} onChanged={changed} compact />}
      {!data.session && !data.canOpen && <div className="plf-card plf-muted">Aucun vote pour ce projet.</div>}
      {data.canOpen && isBureau && (
        <div className="plf-card">
          <div className="plf-title">Ouvrir le vote des membres</div>
          <div className="plf-note">Les membres de l&apos;antenne du projet (toute l&apos;association si le projet n&apos;a pas d&apos;antenne) seront notifiés et pourront voter, de façon anonyme. Les valeurs vides reprennent les réglages de l&apos;association.</div>
          <div className="plf-grid2">
            <label className="plf-label">Durée (jours)
              <input className="plf-input" type="number" min={1} max={90} value={days} onChange={(e) => setDays(e.target.value)} />
            </label>
            <label className="plf-label">Quorum (% de participation)
              <input className="plf-input" type="number" min={1} max={100} placeholder="Aucun" value={quorum} onChange={(e) => setQuorum(e.target.value)} />
            </label>
            <label className="plf-label">Seuil d&apos;approbation (% de « pour »)
              <input className="plf-input" type="number" min={1} max={100} placeholder="50" value={approval} onChange={(e) => setApproval(e.target.value)} />
            </label>
            <label className="plf-label">Cotisations des votants
              <select className="plf-input" value={late} onChange={(e) => setLate(e.target.value)}>
                <option value="default">Réglage de l&apos;association</option>
                <option value="none">Aucune condition</option>
                <option value="0">À jour de cotisation</option>
                <option value="1">Retard toléré : 1 mois</option>
                <option value="2">Retard toléré : 2 mois</option>
                <option value="3">Retard toléré : 3 mois</option>
                <option value="6">Retard toléré : 6 mois</option>
              </select>
            </label>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', fontSize: '.8rem', fontWeight: 700 }}>
            <input type="checkbox" checked={abstain} onChange={(e) => setAbstain(e.target.checked)} /> Autoriser l&apos;abstention
          </label>
          {formError && <div className="plf-err">{formError}</div>}
          <div><button type="button" className="plf-btn primary" disabled={busy} onClick={open}>🗳️ Ouvrir le vote</button></div>
        </div>
      )}
    </div>
  );
}
