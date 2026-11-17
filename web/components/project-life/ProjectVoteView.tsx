// web/components/project-life/ProjectVoteView.tsx
//
// v1.1 — 🆕 AJOUT : affichage de la condition « à jour de cotisation » et du motif d'inéligibilité (AVANT le clic) ; les boutons de vote
//   sont masqués pour un membre en retard.//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : carte d'un VOTE DES MEMBRES sur un projet, partagée par la
//   page membre « Votes des projets », la page du bureau et la fiche projet.
//   • membre : 3 gros boutons Pour / Contre / Abstention (confirmation avant envoi, vote anonyme et définitif),
//     décompte en direct (ou masqué jusqu'à la clôture selon le réglage de l'association) ;
//   • bureau : clôturer / annuler un vote en cours, puis APPLIQUER la décision au projet (le bureau garde la
//     main : une décision contraire au résultat exige un motif).
//   Aucune information sur les votants n'est jamais affichée.
//
'use client';

import { useState } from 'react';
import { projectVotesApi, type ApplyTarget, type ProjectVote, type VoteChoice } from '../../lib/project-votes-api';
import { formatCurrency, formatDate } from '../../lib/format';
import { Bar, errMsg, LifeStyles } from './life-ui';

const OUTCOME: Record<string, { color: string; bg: string }> = {
  APPROVED: { color: '#059669', bg: 'rgba(16,185,129,.12)' },
  REJECTED: { color: '#DC2626', bg: 'rgba(220,38,38,.10)' },
  TIE: { color: '#D97706', bg: 'rgba(245,158,11,.14)' },
  QUORUM_NOT_REACHED: { color: '#D97706', bg: 'rgba(245,158,11,.14)' },
  NO_VOTES: { color: '#64748B', bg: 'rgba(100,116,139,.12)' },
};

const STATUS: Record<string, string> = {
  OPEN: 'Vote en cours',
  CLOSED: 'Vote clos',
  PUBLISHED: 'Décision appliquée',
  CANCELLED: 'Vote annulé',
  DRAFT: 'Brouillon',
};

const TARGETS: Array<{ value: ApplyTarget; label: string }> = [
  { value: 'APPROVED', label: 'Approuver le projet' },
  { value: 'UNDER_REVIEW', label: 'Renvoyer à l’examen du bureau' },
  { value: 'CANCELLED', label: 'Annuler le projet' },
];

function timeLeft(endsAt: string | null): string | null {
  if (!endsAt) return null;
  const ms = new Date(endsAt).getTime() - Date.now();
  if (ms <= 0) return 'Terminé';
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return 'Moins d’une heure';
  if (h < 48) return `${h} h restantes`;
  return `${Math.floor(h / 24)} jours restants`;
}

export function ProjectVoteView({
  vote,
  isBureau = false,
  isMember = false,
  onChanged,
  compact = false,
}: {
  vote: ProjectVote;
  isBureau?: boolean;
  isMember?: boolean;
  onChanged?: () => void;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<VoteChoice | null>(null);
  const [target, setTarget] = useState<ApplyTarget | ''>('');
  const [comment, setComment] = useState('');
  const [applying, setApplying] = useState(false);

  const t = vote.tally;
  const open = vote.status === 'OPEN';
  const left = timeLeft(vote.endsAt);
  const p = vote.project;
  const out = vote.outcome ? OUTCOME[vote.outcome.code] ?? OUTCOME.NO_VOTES : null;
  const eligible = !vote.myEligibility || vote.myEligibility.ok;
  const canVote = isMember && open && !vote.hasVoted && eligible && (!left || left !== 'Terminé');

  const run = (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    void fn()
      .then(() => { setPending(null); setApplying(false); onChanged?.(); })
      .catch((e: unknown) => setError(errMsg(e)))
      .finally(() => setBusy(false));
  };

  const yes = t.yes ?? 0;
  const no = t.no ?? 0;
  const abst = t.abstain ?? 0;
  const expressed = yes + no;

  return (
    <article className="plf-card" style={{ overflow: 'hidden' }}>
      <LifeStyles />
      {!compact && p?.coverUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.coverUrl} alt="" style={{ width: '100%', height: 130, objectFit: 'cover', borderRadius: 12, display: 'block' }} />
      )}
      <div className="plf-head">
        <span className="plf-title" style={{ overflowWrap: 'anywhere' }}>{p?.title ?? vote.title}</span>
        <span className="plf-chip" style={{ color: open ? '#2563EB' : '#64748B', background: open ? 'rgba(37,99,235,.10)' : 'rgba(100,116,139,.12)' }}>
          {STATUS[vote.status] ?? vote.status}
        </span>
      </div>

      {(vote.description || p?.summary) && !compact && (
        <p style={{ margin: 0, fontSize: '.84rem', lineHeight: 1.55, color: 'var(--fg-374151,#374151)', overflowWrap: 'anywhere' }}>{vote.description ?? p?.summary}</p>
      )}
      <div className="plf-row-sub">
        {p?.budget != null && <>Budget : <b>{formatCurrency(p.budget, p.currency ?? 'EUR')}</b> · </>}
        {p?.locationText && <>{p.locationText} · </>}
        {open && vote.endsAt ? <>Jusqu&apos;au {formatDate(vote.endsAt)} ({left})</> : vote.closedAt ? <>Clos le {formatDate(vote.closedAt)}</> : null}
      </div>

      {/* Décompte */}
      <div style={{ display: 'grid', gap: '.5rem' }}>
        <div className="plf-row-sub">
          Participation : <b>{t.voters}</b> / {t.electorate} membres ({t.participationPercent} %)
          {t.quorumPercent !== null && <> · quorum {t.quorumPercent} % {t.quorumReached ? '✓' : '(non atteint)'}</>}
        </div>
        <Bar percent={t.participationPercent} color="#64748B" />
        {vote.resultsHidden ? (
          <div className="plf-note">Les résultats seront affichés à la clôture du vote.</div>
        ) : (
          <div style={{ display: 'grid', gap: '.35rem' }}>
            <div style={{ display: 'flex', height: 14, borderRadius: 99, overflow: 'hidden', background: 'var(--bg-e5e7eb,#E5E7EB)' }} aria-label={`${yes} pour, ${no} contre, ${abst} abstentions`}>
              {expressed + abst > 0 && (
                <>
                  <i style={{ width: `${(yes / (expressed + abst)) * 100}%`, background: '#059669', transition: 'width .9s' }} />
                  <i style={{ width: `${(no / (expressed + abst)) * 100}%`, background: '#DC2626', transition: 'width .9s' }} />
                  <i style={{ width: `${(abst / (expressed + abst)) * 100}%`, background: '#94A3B8', transition: 'width .9s' }} />
                </>
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem .9rem', fontSize: '.78rem', fontWeight: 700 }}>
              <span style={{ color: '#059669' }}>Pour : {yes}</span>
              <span style={{ color: '#DC2626' }}>Contre : {no}</span>
              <span style={{ color: '#64748B' }}>Abstention : {abst}</span>
              {t.yesSharePercent != null && <span>· {t.yesSharePercent} % pour (seuil {vote.rules.approvalPercent} %)</span>}
            </div>
          </div>
        )}
      </div>

      {vote.outcome && out && (
        <div className="plf-chip" style={{ color: out.color, background: out.bg, justifySelf: 'start', fontSize: '.78rem', padding: '.35rem .8rem' }}>
          Résultat : {vote.outcome.label}
        </div>
      )}

      {vote.rules.maxLateMonths !== null && (
        <div className="plf-row-sub">
          🧾 Réservé aux membres {vote.rules.maxLateMonths === 0 ? 'à jour de leurs cotisations' : `ayant au plus ${vote.rules.maxLateMonths} mois de retard de cotisation`}.
        </div>
      )}

      {/* Membre */}
      {isMember && open && !vote.hasVoted && vote.myEligibility && !vote.myEligibility.ok && (
        <div className="plf-err">{vote.myEligibility.reason ?? 'Vous ne remplissez pas la condition de cotisation pour ce vote.'}</div>
      )}
      {isMember && vote.hasVoted && open && <div className="plf-ok">✓ Votre vote a bien été enregistré (anonyme). Merci !</div>}
      {canVote && (
        <div style={{ display: 'grid', gap: '.5rem' }}>
          {pending === null ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: '.5rem' }}>
              <button type="button" className="plf-btn good" style={{ minHeight: 48, fontSize: '.88rem' }} onClick={() => setPending('YES')}>👍 Pour</button>
              <button type="button" className="plf-btn" style={{ minHeight: 48, fontSize: '.88rem', background: '#DC2626', borderColor: '#DC2626', color: '#fff' }} onClick={() => setPending('NO')}>👎 Contre</button>
              {vote.rules.allowAbstain && <button type="button" className="plf-btn" style={{ minHeight: 48, fontSize: '.88rem' }} onClick={() => setPending('ABSTAIN')}>🤝 Abstention</button>}
            </div>
          ) : (
            <div className="plf-form">
              <div style={{ fontSize: '.84rem', fontWeight: 700 }}>
                Confirmer : {pending === 'YES' ? 'Pour' : pending === 'NO' ? 'Contre' : 'Abstention'} ? Le vote est anonyme et définitif.
              </div>
              <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
                <button type="button" className="plf-btn primary" disabled={busy} onClick={() => run(() => projectVotesApi.vote(vote.id, pending))}>Confirmer mon vote</button>
                <button type="button" className="plf-btn" disabled={busy} onClick={() => setPending(null)}>Changer</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bureau */}
      {isBureau && open && (
        <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
          <button type="button" className="plf-btn primary" disabled={busy} onClick={() => { if (window.confirm('Clôturer le vote maintenant ? Plus personne ne pourra voter.')) run(() => projectVotesApi.close(vote.id)); }}>Clôturer le vote</button>
          <button type="button" className="plf-btn bad" disabled={busy} onClick={() => { if (window.confirm('Annuler ce vote ? Les bulletins déjà déposés seront ignorés.')) run(() => projectVotesApi.cancel(vote.id)); }}>Annuler le vote</button>
        </div>
      )}
      {isBureau && vote.canApply && vote.outcome && (
        <div className="plf-form">
          {!applying ? (
            <button type="button" className="plf-btn good" onClick={() => { setApplying(true); setTarget(vote.outcome?.suggestedTarget ?? 'UNDER_REVIEW'); }}>
              Appliquer la décision au projet
            </button>
          ) : (
            <>
              <label className="plf-label">Décision du bureau
                <select className="plf-input" value={target} onChange={(e) => setTarget(e.target.value as ApplyTarget)}>
                  {TARGETS.map((x) => <option key={x.value} value={x.value}>{x.label}{x.value === vote.outcome?.suggestedTarget ? ' (suggéré)' : ''}</option>)}
                </select>
              </label>
              <label className="plf-label">Commentaire (obligatoire si la décision va à l&apos;encontre du résultat)
                <textarea className="plf-input" maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />
              </label>
              <div style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }}>
                <button type="button" className="plf-btn good" disabled={busy || !target} onClick={() => run(() => projectVotesApi.apply(vote.id, { target: target as ApplyTarget, comment: comment.trim() || undefined }))}>Valider la décision</button>
                <button type="button" className="plf-btn" disabled={busy} onClick={() => setApplying(false)}>Retour</button>
              </div>
            </>
          )}
        </div>
      )}
      {error && <div className="plf-err">{error}</div>}
    </article>
  );
}
