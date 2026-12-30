// web/app/(protected)/member/elections/candidats/page.tsx
//
// v1.0 — 🆕 « Les candidats » : photo et motivation de chaque candidat validé, par poste, avant le jour du vote.
//
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AppShell } from '../../../../../components/layout/AppShell';
import { PublicCandidateElection, candidaciesApi, errorText, frDate } from '../../../../../lib/candidacies-api';

type Candidate = PublicCandidateElection['positions'][number]['candidates'][number];

export default function CandidatesPage() {
  const [lists, setLists] = useState<PublicCandidateElection[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    candidaciesApi
      .candidates()
      .then(setLists)
      .catch((e) => {
        setError(errorText(e));
        setLists([]);
      });
  }, []);

  return (
    <AppShell title="Les candidats">
      <style>{CSS}</style>
      <div className="cdp">
        <Link href="/member/elections" className="cdp-back">‹ Élections</Link>

        {lists === null && <p className="cdp-empty">Chargement…</p>}
        {error && <p className="cdp-empty" role="alert">{error}</p>}
        {lists?.length === 0 && !error && <p className="cdp-empty">Aucun candidat à présenter pour le moment.</p>}

        {lists?.map((election) => (
          <section key={election.electionId}>
            <header className="cdp-head">
              <h1>{election.title}</h1>
              <p>
                {election.voting
                  ? 'Le vote est ouvert.'
                  : election.startsAt
                    ? `Vote à partir du ${frDate(election.startsAt)}.`
                    : 'Date du vote à venir.'}
                {election.provisional && ' Liste provisoire : les candidatures sont encore ouvertes.'}
              </p>
              {election.voting && <Link href="/member/elections" className="cdp-vote">Aller voter</Link>}
            </header>

            {election.positions.map((position) => (
              <div key={position.id} className="cdp-position">
                <h2>
                  {position.title} <span>{position.candidates.length}</span>
                </h2>
                {position.candidates.length === 0 ? (
                  <p className="cdp-empty">Pas encore de candidat.</p>
                ) : (
                  <div className="cdp-grid">
                    {position.candidates.map((c, i) => (
                      <CandidateCard key={c.id} candidate={c} index={i} />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </section>
        ))}
      </div>
    </AppShell>
  );
}

function CandidateCard({ candidate, index }: { candidate: Candidate; index: number }) {
  const [open, setOpen] = useState(false);
  const text = candidate.motivation?.trim() ?? '';
  const long = text.length > 140 || text.split('\n').length > 3;

  return (
    <article className="cdp-card" style={{ animationDelay: `${Math.min(index, 8) * 0.07}s` }}>
      <div className="cdp-photo">
        {candidate.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={candidate.photoUrl} alt={`Photo de ${candidate.name}`} loading="lazy" />
        ) : (
          <span aria-hidden="true">{candidate.name.charAt(0)}</span>
        )}
      </div>
      <h3>{candidate.name}</h3>
      <small>
        {candidate.antenna ?? ''}
        {candidate.isMe && <b>Vous</b>}
      </small>
      {text ? (
        <>
          <p className={long && !open ? 'clamp' : ''}>{text}</p>
          {long && (
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
              {open ? 'Réduire' : 'Lire la suite'}
            </button>
          )}
        </>
      ) : (
        <p className="cdp-none">Pas de motivation renseignée.</p>
      )}
    </article>
  );
}

const CSS = `
.cdp{max-width:900px;margin:0 auto;padding:.25rem 0 6rem;color:var(--fg-0f172a,#0F172A)}
.cdp-back{display:inline-block;margin-bottom:.8rem;font-size:.82rem;font-weight:700;color:var(--fg-64748b,#64748B);text-decoration:none}
.cdp section+section{margin-top:2rem}
.cdp-head h1{margin:0;font-size:1.3rem}
.cdp-head p{margin:.25rem 0 0;font-size:.8rem;color:var(--fg-64748b,#64748B)}
.cdp-vote{display:inline-block;margin-top:.6rem;padding:.55rem 1.1rem;border-radius:12px;background:#6D28D9;color:#fff;font-size:.82rem;font-weight:800;text-decoration:none}
.cdp-position h2{display:flex;align-items:center;gap:.5rem;margin:1.4rem 0 .7rem;font-size:1rem}
.cdp-position h2 span{font-size:.7rem;background:var(--bg-f1f5f9,#F1F5F9);border-radius:99px;padding:.1rem .55rem}
.cdp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:.8rem}
.cdp-card{display:flex;flex-direction:column;align-items:center;text-align:center;background:var(--bg-ffffff,#fff);border:1px solid var(--bd-e2e8f0,#E2E8F0);border-radius:22px;padding:1.2rem 1rem 1rem;box-shadow:0 10px 28px rgba(15,23,42,.09);animation:cdp-in .45s ease backwards}
.cdp-photo{width:108px;height:108px;border-radius:50%;padding:4px;background:linear-gradient(135deg,#6D28D9,#EC4899 55%,#F59E0B)}
.cdp-photo img,.cdp-photo span{width:100%;height:100%;border-radius:50%;object-fit:cover;border:3px solid var(--bg-ffffff,#fff);display:flex;align-items:center;justify-content:center;background:var(--bg-f1f5f9,#F1F5F9);font-size:2rem;font-weight:800;color:#6D28D9}
.cdp-card h3{margin:.75rem 0 .1rem;font-size:.98rem;overflow-wrap:anywhere}
.cdp-card small{display:flex;gap:.4rem;align-items:center;font-size:.72rem;color:var(--fg-64748b,#64748B)}
.cdp-card small b{background:#EDE9FE;color:#6D28D9;border-radius:99px;padding:.05rem .5rem}
.cdp-card p{margin:.7rem 0 0;font-size:.82rem;line-height:1.55;color:var(--fg-475569,#475569);white-space:pre-wrap;overflow-wrap:anywhere}
.cdp-card p.clamp{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.cdp-card p.cdp-none{font-style:italic;opacity:.7}
.cdp-card button{margin-top:.4rem;border:none;background:none;color:#6D28D9;font:inherit;font-size:.76rem;font-weight:800;cursor:pointer;min-height:32px}
.cdp-empty{font-size:.82rem;color:var(--fg-64748b,#64748B)}
@keyframes cdp-in{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.cdp-card{animation:none}}
`;
