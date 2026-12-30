// web/components/candidacies/ElectionHomeBanner.tsx
//
// v1.1 — lien « Découvrez les candidats » avant le jour du vote.
//
// v1.0 — 🆕 Accueil : lien « Candidater » tant que les candidatures sont ouvertes, puis message de victoire
//   avec confettis après l'annonce des résultats (réductible, réglage par appareil).
//
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Announcement, OpenCandidacyElection, PublicCandidateElection, candidaciesApi, frDate } from '../../lib/candidacies-api';

const COLORS = ['#FACC15', '#F472B6', '#38BDF8', '#4ADE80', '#FB923C', '#FFFFFF'];
/** Positions fixes (pas de hasard au rendu) : 28 confettis répartis sur la largeur. */
const CONFETTI = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: (i % 9) * 0.35,
  duration: 2.8 + (i % 5) * 0.45,
  color: COLORS[i % COLORS.length],
  round: i % 3 === 0,
}));

const storageKey = (id: string) => `election-banner-reduced:${id}`;

export function ElectionHomeBanner() {
  const [open, setOpen] = useState<OpenCandidacyElection[]>([]);
  const [lists, setLists] = useState<PublicCandidateElection[]>([]);
  const [news, setNews] = useState<Announcement | null>(null);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    candidaciesApi.open().then(setOpen).catch(() => undefined);
    candidaciesApi.candidates().then(setLists).catch(() => undefined);
    candidaciesApi
      .announcement()
      .then(({ announcement }) => {
        if (!announcement) return;
        try {
          setReduced(localStorage.getItem(storageKey(announcement.electionId)) === '1');
        } catch { /* stockage indisponible */ }
        setNews(announcement);
      })
      .catch(() => undefined);
  }, []);

  const toggle = (next: boolean) => {
    setReduced(next);
    try {
      localStorage.setItem(storageKey(news!.electionId), next ? '1' : '0');
    } catch { /* stockage indisponible */ }
  };

  // Pendant les candidatures, la carte « Candidatures ouvertes » suffit (le lien est sur la page Élections).
  const discover = lists.filter((l) => !open.some((o) => o.electionId === l.electionId));

  if (!news && open.length === 0 && discover.length === 0) return null;

  return (
    <div className="ehb">
      <style>{CSS}</style>

      {news && reduced && (
        <button type="button" className="ehb-strip" onClick={() => toggle(false)}>
          🏆 Résultats : {news.title} <b>Voir</b>
        </button>
      )}

      {news && !reduced && (
        <section className="ehb-hero" aria-label="Résultats des élections">
          <div className="ehb-confetti" aria-hidden="true">
            {CONFETTI.map((c, i) => (
              <i
                key={i}
                style={{
                  left: `${c.left}%`,
                  background: c.color,
                  borderRadius: c.round ? '50%' : 2,
                  animationDelay: `${c.delay}s`,
                  animationDuration: `${c.duration}s`,
                }}
              />
            ))}
          </div>
          <button type="button" className="ehb-close" onClick={() => toggle(true)} aria-label="Réduire">✕</button>
          <div className="ehb-trophy" aria-hidden="true">🏆</div>
          <h2>{news.youWon ? 'Bravo, vous êtes élu(e) !' : 'Les résultats sont là !'}</h2>
          <p>Félicitations aux vainqueurs de « {news.title} »</p>
          <div className="ehb-winners">
            {news.positions.map((p, i) => (
              <article key={i} style={{ animationDelay: `${0.15 + i * 0.12}s` }}>
                {p.winner?.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.winner.photoUrl} alt="" />
                ) : (
                  <span>{p.winner ? p.winner.name.charAt(0) : '—'}</span>
                )}
                <div>
                  <small>{p.title}</small>
                  <strong>
                    {p.winner ? p.winner.name : p.tied.length ? `Égalité : ${p.tied.join(', ')}` : 'Poste non pourvu'}
                  </strong>
                </div>
                {p.winner && <em>{p.winner.percentage} %</em>}
              </article>
            ))}
          </div>
        </section>
      )}

      {discover.map((l) => (
        <Link key={l.electionId} href="/member/elections/candidats" className="ehb-apply">
          <span aria-hidden="true">🗳️</span>
          <div>
            <strong>Découvrez les candidats</strong>
            <small>{l.title}{l.voting ? ' · vote ouvert' : l.startsAt ? ` · vote le ${frDate(l.startsAt)}` : ''}</small>
          </div>
          <b aria-hidden="true">›</b>
        </Link>
      ))}

      {open.map((e) => (
        <Link key={e.electionId} href="/member/elections" className="ehb-apply">
          <span aria-hidden="true">🙋</span>
          <div>
            <strong>{e.mine && e.mine.status !== 'WITHDRAWN' ? 'Suivre ma candidature' : 'Candidatures ouvertes'}</strong>
            <small>{e.title} · jusqu’au {frDate(e.endsAt)}</small>
          </div>
          <b aria-hidden="true">›</b>
        </Link>
      ))}
    </div>
  );
}

const CSS = `
.ehb{display:flex;flex-direction:column;gap:.7rem;margin:0 0 1rem}
.ehb-hero{position:relative;overflow:hidden;border-radius:22px;padding:1.2rem 1rem 1rem;text-align:center;color:#fff;background:linear-gradient(140deg,#7C2D12,#B45309 45%,#7E22CE);box-shadow:0 14px 34px rgba(124,45,18,.35);animation:ehb-pop .45s cubic-bezier(.2,1.4,.4,1)}
.ehb-hero h2{margin:.3rem 0 .2rem;font-size:1.2rem;color:#fff;position:relative}
.ehb-hero p{margin:0 0 .9rem;font-size:.8rem;opacity:.92;position:relative}
.ehb-trophy{font-size:2.6rem;line-height:1;position:relative;animation:ehb-bounce 1.8s ease-in-out infinite}
.ehb-confetti{position:absolute;inset:0;pointer-events:none}
.ehb-confetti i{position:absolute;top:-12px;width:8px;height:11px;animation:ehb-fall linear infinite}
.ehb-close{position:absolute;top:.6rem;right:.6rem;z-index:1;width:32px;height:32px;border-radius:10px;border:none;background:rgba(255,255,255,.18);color:#fff;cursor:pointer}
.ehb-winners{position:relative;display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:.55rem;text-align:left}
.ehb-winners article{display:flex;align-items:center;gap:.65rem;padding:.6rem .7rem;border-radius:15px;background:#fff;color:#0F172A;animation:ehb-rise .5s ease backwards}
.ehb-winners img,.ehb-winners article>span{width:42px;height:42px;border-radius:50%;object-fit:cover;flex:0 0 42px}
.ehb-winners article>span{display:flex;align-items:center;justify-content:center;background:#FEF3C7;color:#B45309;font-weight:800}
.ehb-winners div{flex:1;min-width:0}
.ehb-winners small{display:block;font-size:.66rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#64748B}
.ehb-winners strong{display:block;font-size:.88rem;overflow-wrap:anywhere}
.ehb-winners em{font-style:normal;font-weight:800;font-size:.78rem;color:#B45309}
.ehb-strip,.ehb-apply{display:flex;align-items:center;gap:.7rem;width:100%;padding:.75rem .85rem;border-radius:16px;border:1px solid var(--bd-e2e8f0,#E2E8F0);background:var(--bg-ffffff,#fff);color:var(--fg-0f172a,#0F172A);box-shadow:0 6px 18px rgba(15,23,42,.07);font:inherit;text-decoration:none;text-align:left;cursor:pointer}
.ehb-strip{justify-content:space-between;font-size:.8rem;font-weight:700}
.ehb-strip b{color:#B45309}
.ehb-apply>span{font-size:1.4rem}
.ehb-apply div{flex:1;min-width:0}
.ehb-apply strong{display:block;font-size:.85rem}
.ehb-apply small{display:block;font-size:.72rem;color:var(--fg-64748b,#64748B)}
.ehb-apply>b{font-size:1.3rem;color:#6D28D9}
@keyframes ehb-fall{to{transform:translateY(520px) rotate(540deg)}}
@keyframes ehb-pop{from{transform:scale(.94);opacity:0}to{transform:none;opacity:1}}
@keyframes ehb-bounce{50%{transform:translateY(-5px) rotate(-6deg)}}
@keyframes ehb-rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.ehb-hero,.ehb-trophy,.ehb-winners article{animation:none}.ehb-confetti{display:none}}
`;
