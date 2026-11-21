// web/components/showcase/PublicProjectsSection.tsx
//
// v1.1 — 📷 PHOTO RÉELLE : plus aucune illustration — chaque carte montre la photo principale réelle du projet
//   (plein cadre, léger dégradé pour la lisibilité). Un projet sans photo s'affiche en carte compacte, sans
//   visuel inventé, avec son statut en tête.
//
// v1.0 — 🆕 NOUVEAU : section « Nos projets » de la page d'accueil, ALIMENTÉE PAR LES VRAIS PROJETS de
//   l'association (route publique /public/projects) — plus de cartes écrites en dur. Statuts réels
//   (Proposé, Validé, En cours, En pause, Terminé…), photo de couverture ou pictogramme, lieu, dates,
//   barre d'avancement animée. Squelettes pendant le chargement ; la section DISPARAÎT s'il n'y a rien
//   à montrer (association sans projet publié, vitrine désactivée ou API indisponible).
//   Styles `pp-` (cartes ombrées, jamais de <table>), thème sombre via variables CSS, mobile d'abord.
//
'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { resolveTenantFromLocation } from '../../lib/legal-api';
import { showcasePublicApi, type PublicShowcase, type ShowcaseItem } from '../../lib/showcase-api';
import { projectStatusStyle } from '../projects/project-status';

interface Props {
  theme: { primary: string; secondary: string };
}

function fmtDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' });
}

function period(p: ShowcaseItem): string | null {
  const a = fmtDate(p.startDate);
  const b = fmtDate(p.endDate);
  if (a && b) return `${a} → ${b}`;
  if (b) return `Échéance : ${b}`;
  if (a) return `Depuis ${a}`;
  return null;
}

export default function PublicProjectsSection({ theme }: Props) {
  const [data, setData] = useState<PublicShowcase | null>(null);

  useEffect(() => {
    let off = false;
    const { domain, code } = resolveTenantFromLocation();
    void showcasePublicApi
      .list(domain, code)
      .then((d) => { if (!off) setData(d); })
      .catch(() => { if (!off) setData({ enabled: false, total: 0, items: [] }); });
    return () => { off = true; };
  }, []);

  const stats = useMemo(() => {
    const items = data?.items ?? [];
    const running = items.filter((i) => i.status === 'IN_PROGRESS').length;
    const done = items.filter((i) => i.status === 'COMPLETED').length;
    return { running, done };
  }, [data]);

  if (data && (!data.enabled || data.items.length === 0)) return null;

  return (
    <section className="pp-section" aria-labelledby="pp-title">
      <style>{`
        .pp-section { max-width: 1080px; margin: 0.5rem auto 0; padding: 0 1.25rem 3.5rem; position: relative; z-index: 3; }
        .pp-head { text-align: center; margin-bottom: 1.6rem; }
        .pp-kicker { font-size: .72rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: ${theme.primary}; margin-bottom: .45rem; }
        .pp-title { font-family: 'Cormorant Garamond', serif; font-weight: 700; font-size: clamp(1.8rem, 4.4vw, 2.4rem); color: var(--fg-0f172a, #0F172A); margin: 0; }
        .pp-stats { display: flex; justify-content: center; flex-wrap: wrap; gap: .5rem; margin-top: .9rem; }
        .pp-stat { font-size: .74rem; font-weight: 800; padding: .32rem .8rem; border-radius: 99px; background: var(--bg-ffffff, #fff); border: 1px solid var(--bd-e2e8f0, #E2E8F0); color: var(--fg-334155, #334155); box-shadow: 0 3px 10px rgba(15,23,42,.05); }
        .pp-stat b { color: ${theme.primary}; }

        .pp-grid { display: grid; grid-template-columns: 1fr; gap: 1.1rem; align-items: start; }
        @media (min-width: 620px) { .pp-grid { grid-template-columns: repeat(2, 1fr); } }
        @media (min-width: 960px) { .pp-grid { grid-template-columns: repeat(3, 1fr); gap: 1.3rem; } }

        .pp-card {
          background: var(--bg-ffffff, #fff); border-radius: 22px; overflow: hidden; display: flex; flex-direction: column;
          box-shadow: 0 8px 28px rgba(15,23,42,.07); border: 1px solid var(--bd-eef1f5, #EEF1F5);
          transition: transform .28s cubic-bezier(.22,1,.36,1), box-shadow .28s;
          animation: ppIn .6s cubic-bezier(.22,1,.36,1) both;
        }
        .pp-card:hover { transform: translateY(-5px); box-shadow: 0 18px 42px rgba(15,23,42,.13); }
        @keyframes ppIn { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: translateY(0); } }

        .pp-cover { position: relative; aspect-ratio: 16 / 10; background: var(--bg-f1f5f9, #F1F5F9); overflow: hidden; }
        .pp-chip.pp-chip-inline { align-self: flex-start; position: static; box-shadow: none; }
        .pp-cover img { object-fit: cover; transition: transform .6s cubic-bezier(.22,1,.36,1); }
        .pp-card:hover .pp-cover img { transform: scale(1.06); }
        .pp-cover::after { content: ''; position: absolute; inset: auto 0 0 0; height: 38%; background: linear-gradient(to top, rgba(15,23,42,.38), transparent); pointer-events: none; }
        .pp-cover-ph { position: relative; }

        .pp-chip { position: absolute; top: .8rem; left: .8rem; font-size: .66rem; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; padding: .28rem .7rem; border-radius: 99px; border: 1px solid; backdrop-filter: blur(6px); box-shadow: 0 4px 12px rgba(15,23,42,.14); }

        .pp-body { padding: 1.1rem 1.2rem 1.3rem; display: flex; flex-direction: column; gap: .5rem; flex: 1; }
        .pp-name { font-size: 1rem; font-weight: 800; color: var(--fg-0f172a, #0F172A); line-height: 1.32; margin: 0; }
        .pp-excerpt { font-size: .82rem; line-height: 1.55; color: var(--fg-64748b, #64748B); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; margin: 0; }
        .pp-meta { display: flex; flex-wrap: wrap; gap: .35rem .9rem; font-size: .72rem; font-weight: 700; color: var(--fg-64748b, #64748B); margin-top: auto; padding-top: .35rem; }
        .pp-meta span { display: inline-flex; align-items: center; gap: .3rem; }

        .pp-prog { margin-top: .2rem; }
        .pp-prog-top { display: flex; justify-content: space-between; font-size: .7rem; font-weight: 800; color: var(--fg-475569, #475569); margin-bottom: .3rem; }
        .pp-bar { height: 7px; border-radius: 99px; background: var(--bg-eef2ff, #EEF2FF); overflow: hidden; }
        .pp-bar > i { display: block; height: 100%; border-radius: 99px; transform-origin: left; animation: ppFill 1.2s cubic-bezier(.22,1,.36,1) .25s both; }
        @keyframes ppFill { from { transform: scaleX(0); } to { transform: scaleX(1); } }

        .pp-skel { height: 320px; border-radius: 22px; background: linear-gradient(100deg, var(--bg-f1f5f9, #F1F5F9) 30%, var(--bg-ffffff, #fff) 50%, var(--bg-f1f5f9, #F1F5F9) 70%); background-size: 200% 100%; animation: ppShim 1.4s linear infinite; }
        @keyframes ppShim { from { background-position: 120% 0; } to { background-position: -120% 0; } }

        @media (prefers-reduced-motion: reduce) {
          .pp-card, .pp-bar > i, .pp-skel { animation: none !important; }
        }
      `}</style>

      <div className="pp-head">
        <div className="pp-kicker">Nos actions</div>
        <h2 id="pp-title" className="pp-title">Nos projets</h2>
        {data && (stats.running > 0 || stats.done > 0) && (
          <div className="pp-stats">
            {stats.running > 0 && <span className="pp-stat"><b>{stats.running}</b> en cours</span>}
            {stats.done > 0 && <span className="pp-stat"><b>{stats.done}</b> terminé{stats.done > 1 ? 's' : ''}</span>}
          </div>
        )}
      </div>

      <div className="pp-grid">
        {!data && [0, 1, 2].map((i) => <div key={i} className="pp-skel" aria-hidden="true" />)}
        {data?.items.map((p, i) => {
          const st = projectStatusStyle(p.status);
          const per = period(p);
          const pct = p.progressPercent;
          return (
            <article key={p.id} className="pp-card" style={{ animationDelay: `${0.05 + i * 0.07}s` }}>
              {p.coverImageUrl && (
                <div className="pp-cover">
                  <Image src={p.coverImageUrl} alt={p.title} fill sizes="(max-width: 620px) 100vw, 360px" unoptimized />
                  <span className="pp-chip" style={{ color: st.color, background: st.bg, borderColor: st.border }}>{p.statusLabel}</span>
                </div>
              )}
              <div className="pp-body">
                {!p.coverImageUrl && (
                  <span className="pp-chip pp-chip-inline" style={{ color: st.color, background: st.bg, borderColor: st.border }}>{p.statusLabel}</span>
                )}
                <h3 className="pp-name">{p.title}</h3>
                {p.excerpt && <p className="pp-excerpt">{p.excerpt}</p>}
                {pct !== null && (
                  <div className="pp-prog">
                    <div className="pp-prog-top"><span>Avancement</span><span>{pct} %</span></div>
                    <div className="pp-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                      <i style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${theme.primary}, ${theme.secondary})` }} />
                    </div>
                  </div>
                )}
                {(p.location || per) && (
                  <div className="pp-meta">
                    {p.location && <span>📍 {p.location}</span>}
                    {per && <span>🗓️ {per}</span>}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
