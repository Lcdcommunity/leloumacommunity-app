// web/components/elections/LiveResults.tsx
//
// v2.0 — (vote anonyme) : résultats EN DIRECT enrichis, sans jamais afficher les votants :
//   • taux de participation (votants / électeurs) avec barre de progression ;
//   • classement des candidats (rang, photo, pourcentage des suffrages exprimés) ;
//   • candidat EN TÊTE mis en valeur (ou avis d'égalité) ;
//   • votes blancs, suffrages exprimés et quorum (atteint / non atteint) quand ils sont configurés.
//   Les champs sont tous optionnels côté type : si le serveur ne les renvoie pas (ancienne version de l'API),
//   l'écran retombe sur l'affichage simple de la v1.2. Mobile : cartes empilées, aucune grille fixe.
//
// v1.2 — (audit du scrutin) : affiche le message du serveur quand les résultats ne sont pas (encore)
//   consultables (ex. « publiés à la clôture ») au lieu de « Aucun résultat » ; l'actualisation automatique
//   (5 s) est suspendue quand l'onglet est masqué (moins de requêtes inutiles quand beaucoup de membres
//   gardent la page ouverte) et reprend dès qu'il redevient visible.
//
// v1.1 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
'use client';

import { useEffect, useState } from 'react';
import { api } from '../../lib/api-client';
import type { PositionResult } from '../../types/election';

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

function fmtPct(n: number | undefined): string {
  return `${(Number.isFinite(n) ? (n as number) : 0).toFixed(1)}%`;
}

export function LiveResults({ electionId }: { electionId: string }) {
  const [results, setResults] = useState<PositionResult[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const fetchData = async () => {
      try {
        const data = await api.getElectionLiveResults(electionId);
        if (mounted) { setResults(data); setMessage(null); }
      } catch (err) {
        console.error("Erreur live results:", err);
        if (mounted) setMessage(err instanceof Error && err.message ? err.message : null);
      }
    };

    void fetchData();
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void fetchData();
    }, 5000);

    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [electionId]);

  if (results.length === 0) {
    return <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--fg-94a3b8, #94A3B8)' }}>{message || 'Aucun résultat à afficher pour le moment.'}</div>;
  }

  return (
    <div className="results-container">
      <style>{`
        .res-pos-block { background: var(--bg-ffffff, white); padding: 1.25rem; border-radius: 20px; border: 1px solid var(--bd-e2e8f0, #E2E8F0); margin-bottom: 1.5rem; box-shadow: 0 6px 22px rgba(15,23,42,0.06); animation: res-in .35s ease both; }
        @keyframes res-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        .res-pos-title { font-size: 1.15rem; font-weight: 800; color: var(--fg-1e3a8a, #1E3A8A); margin-bottom: 1rem; display: flex; flex-wrap: wrap; gap: .5rem; justify-content: space-between; align-items: center; }
        .res-total-badge { font-size: 0.7rem; background: var(--bg-eff6ff, #EFF6FF); padding: 0.3rem 0.8rem; border-radius: 99px; color: var(--fg-2563eb, #2563EB); border: 1px solid var(--bd-bfdbfe, #BFDBFE); text-transform: uppercase; letter-spacing: 0.05em; white-space: nowrap; }

        .res-part { background: var(--bg-f8fafc, #F8FAFC); border: 1px solid var(--bd-e2e8f0, #E2E8F0); border-radius: 14px; padding: .8rem .9rem; margin-bottom: 1.1rem; }
        .res-part-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: .4rem; font-size: .8rem; font-weight: 700; color: var(--fg-0f172a, #0F172A); margin-bottom: .5rem; }
        .res-part-top small { font-weight: 600; color: var(--fg-64748b, #64748B); }
        .res-part-bg { height: 10px; background: var(--bg-e2e8f0, #E2E8F0); border-radius: 99px; overflow: hidden; }
        .res-part-fill { height: 100%; background: linear-gradient(90deg, #059669, #34D399); border-radius: 99px; transition: width 1s cubic-bezier(0.34, 1.4, 0.64, 1); }
        .res-quorum { display: inline-block; margin-top: .55rem; font-size: .72rem; font-weight: 800; padding: .2rem .65rem; border-radius: 99px; }
        .res-quorum.ok { background: #DCFCE7; color: #166534; }
        .res-quorum.ko { background: #FEF3C7; color: #92400E; }

        .res-tie { background: #FEF3C7; color: #92400E; border-radius: 12px; padding: .55rem .8rem; font-size: .8rem; font-weight: 700; margin-bottom: 1rem; }

        .cand-row { margin-bottom: .9rem; padding: .7rem .8rem; border-radius: 14px; border: 1px solid transparent; }
        .cand-row.leader { background: linear-gradient(135deg, rgba(37,99,235,.08), rgba(96,165,250,.12)); border-color: var(--bd-bfdbfe, #BFDBFE); }
        .cand-head { display: flex; align-items: center; gap: .7rem; margin-bottom: .55rem; min-width: 0; }
        .cand-rank { flex: 0 0 auto; width: 26px; height: 26px; border-radius: 50%; background: var(--bg-f1f5f9, #F1F5F9); color: var(--fg-475569, #475569); font-size: .75rem; font-weight: 800; display: flex; align-items: center; justify-content: center; }
        .cand-row.leader .cand-rank { background: #2563EB; color: #fff; }
        .cand-avatar { flex: 0 0 auto; width: 38px; height: 38px; border-radius: 50%; object-fit: cover; background: var(--bg-dbeafe, #DBEAFE); color: var(--fg-1e3a8a, #1E3A8A); font-size: .8rem; font-weight: 800; display: flex; align-items: center; justify-content: center; overflow: hidden; }
        .cand-avatar img { width: 100%; height: 100%; object-fit: cover; }
        .cand-name { flex: 1 1 auto; min-width: 0; font-size: .9rem; font-weight: 700; color: var(--fg-0f172a, #0F172A); overflow-wrap: anywhere; }
        .cand-lead { display: inline-block; margin-left: .4rem; font-size: .62rem; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; background: #2563EB; color: #fff; padding: .15rem .5rem; border-radius: 99px; vertical-align: middle; }
        .cand-score { flex: 0 0 auto; text-align: right; }
        .percentage-text { color: var(--fg-2563eb, #2563EB); font-family: 'DM Mono', monospace; font-size: 0.95rem; font-weight: 800; display: block; }
        .cand-votes { font-size: .68rem; color: var(--fg-64748b, #64748B); font-weight: 600; }

        .progress-bg { height: 12px; background: var(--bg-f1f5f9, #F1F5F9); border-radius: 99px; overflow: hidden; position: relative; }
        .progress-fill { height: 100%; background: linear-gradient(90deg, #2563EB, #60A5FA); border-radius: 99px; transition: width 1s cubic-bezier(0.34, 1.4, 0.64, 1); }
        .progress-fill.blank { background: linear-gradient(90deg, #94A3B8, #CBD5E1); }

        .res-foot { display: flex; flex-wrap: wrap; gap: .5rem .9rem; margin-top: .6rem; font-size: .72rem; color: var(--fg-64748b, #64748B); font-weight: 600; }
        @media (max-width: 480px) { .res-pos-block { padding: 1rem; border-radius: 16px; } .cand-avatar { width: 34px; height: 34px; } }
        @media (prefers-reduced-motion: reduce) { .res-pos-block { animation: none; } .progress-fill, .res-part-fill { transition: none; } }
      `}</style>

      {results.map((pos) => {
        const part = pos.participation;
        const valid = pos.validVotes ?? pos.totalVotes;
        const blank = pos.blankVotes ?? 0;
        const showBlank = pos.blankVoteEnabled !== false && (blank > 0 || pos.blankVoteEnabled === true);
        const blankPct = pos.totalVotes > 0 ? (blank / pos.totalVotes) * 100 : 0;
        const quorum = pos.quorum;
        const hasQuorum = !!quorum && quorum.requiredPercent != null && quorum.requiredPercent > 0;
        return (
          <div key={pos.id} className="res-pos-block">
            <div className="res-pos-title">
              <span>{pos.title}</span>
              <span className="res-total-badge">{pos.totalVotes} vote{pos.totalVotes > 1 ? 's' : ''} déposé{pos.totalVotes > 1 ? 's' : ''}</span>
            </div>

            {part && (
              <div className="res-part">
                <div className="res-part-top">
                  <span>Participation : {fmtPct(part.percentage)}</span>
                  <small>{part.voted} votant{part.voted > 1 ? 's' : ''} sur {part.electorate} électeur{part.electorate > 1 ? 's' : ''}</small>
                </div>
                <div className="res-part-bg">
                  <div className="res-part-fill" style={{ width: `${Math.min(100, Math.max(0, part.percentage))}%` }} />
                </div>
                {hasQuorum && (
                  <span className={`res-quorum ${quorum!.reached ? 'ok' : 'ko'}`}>
                    {quorum!.reached ? '✓ Quorum atteint' : '⏳ Quorum non atteint'} ({quorum!.requiredPercent} % requis)
                  </span>
                )}
              </div>
            )}

            {pos.tie && (
              <div className="res-tie">⚖️ Égalité en tête : plusieurs candidats ont le même nombre de voix.</div>
            )}

            {pos.results.map((cand, i) => {
              const isLeader = !!cand.isLeader && !pos.tie;
              return (
                <div key={cand.candidateId} className={`cand-row${isLeader ? ' leader' : ''}`}>
                  <div className="cand-head">
                    <span className="cand-rank">{cand.rank ?? i + 1}</span>
                    <span className="cand-avatar">
                      {cand.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={cand.photoUrl} alt="" loading="lazy" />
                      ) : (
                        initials(cand.name)
                      )}
                    </span>
                    <span className="cand-name">
                      {cand.name}
                      {isLeader && <span className="cand-lead">En tête</span>}
                    </span>
                    <span className="cand-score">
                      <span className="percentage-text">{fmtPct(cand.percentage)}</span>
                      <span className="cand-votes">{cand.votes} voix</span>
                    </span>
                  </div>
                  <div className="progress-bg">
                    <div className="progress-fill" style={{ width: `${Math.min(100, Math.max(0, cand.percentage))}%` }} />
                  </div>
                </div>
              );
            })}

            {showBlank && (
              <div className="cand-row">
                <div className="cand-head">
                  <span className="cand-rank">∅</span>
                  <span className="cand-name">Vote blanc</span>
                  <span className="cand-score">
                    <span className="percentage-text" style={{ color: 'var(--fg-64748b, #64748B)' }}>{fmtPct(blankPct)}</span>
                    <span className="cand-votes">{blank} voix</span>
                  </span>
                </div>
                <div className="progress-bg">
                  <div className="progress-fill blank" style={{ width: `${Math.min(100, blankPct)}%` }} />
                </div>
              </div>
            )}

            <div className="res-foot">
              <span>Suffrages exprimés : {valid}</span>
              {pos.blankVoteEnabled !== false && <span>Blancs : {blank}</span>}
              <span>Les pourcentages des candidats portent sur les suffrages exprimés.</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
