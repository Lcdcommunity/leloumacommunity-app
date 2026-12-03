// web/components/profile-completion/ProfileCompletionBanner.tsx
//
// v1.0 — 🆕 NOUVEAU : alerte « Complétez votre profil » en tête du tableau de bord du membre.
//   Affichée À CHAQUE connexion / ouverture de l'accueil tant qu'il manque une information indispensable à la carte de
//   membre (photo, naissance, origine, résidence, profession ou poste — réglable par association). Toute la carte est
//   cliquable et mène à la page de profil (/member/profile?completer=1), où les champs manquants sont mis en évidence ;
//   chaque pastille mène directement au bloc concerné. Aucun bouton « fermer » : elle disparaît d'elle-même dès que le
//   profil est complet (ou si l'API ne répond pas). Carte ombrée animée, mobile d'abord, styles `pcb-`.
//
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { profileCompletionApi, profileLink, type ProfileCompletion } from '../../lib/profile-completion-api';

const SECTION_ICON: Record<string, string> = { photo: '📸', identite: '🪪', naissance: '🎂', poste: '💼', adresse: '📍' };

export function ProfileCompletionBanner() {
  const [data, setData] = useState<ProfileCompletion | null>(null);

  useEffect(() => {
    let off = false;
    void profileCompletionApi
      .me()
      .then((d) => { if (!off) setData(d); })
      .catch(() => { if (!off) setData(null); });
    return () => { off = true; };
  }, []);

  if (!data || !data.show) return null;

  const n = data.missing.length;
  const r = 24;
  const circ = 2 * Math.PI * r;

  return (
    <section className="pcb" role="alert" aria-live="polite">
      <style>{`
        .pcb { position: relative; overflow: hidden; border-radius: 22px; margin: 0 0 1.1rem; color: #fff;
          background: linear-gradient(135deg, #0F3D2E 0%, #1B5E42 52%, #C89F3D 135%);
          box-shadow: 0 16px 38px rgba(15,61,46,.30); animation: pcbIn .6s cubic-bezier(.22,1,.36,1) both; }
        .pcb::before, .pcb::after { content: ''; position: absolute; border-radius: 50%; background: rgba(255,255,255,.1); pointer-events: none; }
        .pcb::before { width: 170px; height: 170px; top: -70px; right: -50px; animation: pcbFloat 8s ease-in-out infinite; }
        .pcb::after { width: 110px; height: 110px; bottom: -50px; left: -30px; animation: pcbFloat 10s ease-in-out -4s infinite; }
        @keyframes pcbIn { from { opacity: 0; transform: translateY(-14px) scale(.98); } to { opacity: 1; transform: none; } }
        @keyframes pcbFloat { 0%,100% { transform: translateY(0); } 50% { transform: translateY(14px); } }
        @keyframes pcbPulse { 0%,100% { box-shadow: 0 0 0 0 rgba(252,209,22,.55); } 60% { box-shadow: 0 0 0 10px rgba(252,209,22,0); } }
        @keyframes pcbArrow { 0%,100% { transform: translateX(0); } 50% { transform: translateX(4px); } }
        .pcb-main { position: relative; z-index: 1; display: block; padding: 1.15rem 1.2rem .55rem; color: inherit; text-decoration: none; -webkit-tap-highlight-color: transparent; }
        .pcb-top { display: flex; align-items: center; gap: .85rem; }
        .pcb-ring { flex: none; position: relative; width: 58px; height: 58px; }
        .pcb-ring svg { transform: rotate(-90deg); display: block; }
        .pcb-ring-val { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: .8rem; }
        .pcb-title { margin: 0; font-family: 'Cormorant Garamond', serif; font-weight: 700; font-size: clamp(1.3rem, 5vw, 1.65rem); line-height: 1.15; }
        .pcb-sub { margin: .2rem 0 0; font-size: .86rem; line-height: 1.45; font-weight: 500; opacity: .95; }
        .pcb-chips { position: relative; z-index: 1; display: flex; flex-wrap: wrap; gap: .45rem; padding: .35rem 1.2rem .3rem; }
        .pcb-chip { display: inline-flex; align-items: center; gap: .35rem; min-height: 36px; padding: .35rem .75rem; border-radius: 99px;
          background: rgba(255,255,255,.16); border: 1px solid rgba(255,255,255,.32); color: #fff; font-size: .78rem; font-weight: 700; text-decoration: none; transition: transform .15s, background .15s; }
        .pcb-chip:hover { background: rgba(255,255,255,.26); }
        .pcb-chip:active { transform: scale(.96); }
        .pcb-foot { position: relative; z-index: 1; display: flex; align-items: center; justify-content: space-between; gap: .6rem; padding: .55rem 1.2rem 1.15rem; }
        .pcb-cta { display: inline-flex; align-items: center; justify-content: center; gap: .45rem; min-height: 46px; padding: .6rem 1.2rem; border-radius: 14px;
          background: #FCD116; color: #0F3D2E; font-size: .88rem; font-weight: 800; text-decoration: none; animation: pcbPulse 2.4s ease-out infinite; }
        .pcb-cta svg { animation: pcbArrow 1.4s ease-in-out infinite; }
        .pcb-hint { font-size: .72rem; opacity: .8; font-weight: 600; text-align: right; }
        @media (max-width: 420px) { .pcb-foot { flex-direction: column; align-items: stretch; } .pcb-hint { text-align: center; } }
        @media (prefers-reduced-motion: reduce) { .pcb, .pcb::before, .pcb::after, .pcb-cta, .pcb-cta svg { animation: none; } }
      `}</style>

      <Link href={profileLink()} className="pcb-main" aria-label="Compléter mon profil">
        <div className="pcb-top">
          <div className="pcb-ring" aria-hidden="true">
            <svg width="58" height="58" viewBox="0 0 58 58">
              <circle cx="29" cy="29" r={r} fill="none" stroke="rgba(255,255,255,.25)" strokeWidth="5" />
              <circle cx="29" cy="29" r={r} fill="none" stroke="#FCD116" strokeWidth="5" strokeLinecap="round"
                strokeDasharray={circ} strokeDashoffset={circ * (1 - data.percent / 100)} />
            </svg>
            <div className="pcb-ring-val">{data.percent}%</div>
          </div>
          <div>
            <h2 className="pcb-title">Complétez votre profil</h2>
            <p className="pcb-sub">
              {n === 1 ? 'Il manque 1 information' : `Il manque ${n} informations`} pour que votre carte de membre soit bien remplie.
            </p>
          </div>
        </div>
      </Link>

      <div className="pcb-chips">
        {data.missing.map((m) => (
          <Link key={m.code} href={profileLink(m.section)} className="pcb-chip">
            <span aria-hidden="true">{SECTION_ICON[m.section] ?? '✏️'}</span>
            {m.label}
          </Link>
        ))}
      </div>

      <div className="pcb-foot">
        <Link href={profileLink()} className="pcb-cta">
          Compléter mon profil
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
        <span className="pcb-hint">1 minute · votre carte sera complète</span>
      </div>
    </section>
  );
}
