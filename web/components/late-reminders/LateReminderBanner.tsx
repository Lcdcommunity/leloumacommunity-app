// web/components/late-reminders/LateReminderBanner.tsx
//
// v1.0 — 🆕 NOUVEAU : message affiché EN PREMIÈRE LIGNE de l'accueil du membre en retard de cotisation
//   (« Lelouma a besoin de vous ! Régularisez votre situation par Orange Money au … »). Texte et numéro viennent
//   des réglages de l'association (rien en dur). Visible tant que le membre est en retard ; disparaît tout seul
//   dès qu'il est à jour, si le réglage est coupé ou si l'API ne répond pas. Carte ombrée animée, mobile d'abord,
//   thème sombre via variables CSS, styles `lrb-`.
//
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { lateRemindersMemberApi, type LateBanner } from '../../lib/late-reminders-api';

export function LateReminderBanner() {
  const [data, setData] = useState<LateBanner | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let off = false;
    void lateRemindersMemberApi
      .banner()
      .then((d) => { if (!off) setData(d); })
      .catch(() => { if (!off) setData({ show: false }); });
    return () => { off = true; };
  }, []);

  if (!data || !data.show) return null;

  const phone = data.paymentPhone ?? null;
  const copy = () => {
    if (!phone) return;
    const done = () => { setCopied(true); window.setTimeout(() => setCopied(false), 2200); };
    if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(phone).then(done).catch(() => undefined);
  };

  return (
    <section className="lrb" role="alert" aria-live="polite">
      <style>{`
        .lrb { position: relative; overflow: hidden; border-radius: 22px; padding: 1.15rem 1.2rem 1.2rem; margin: 0 0 1.1rem; color: #fff;
          background: linear-gradient(135deg, #B91C1C 0%, #E11D48 55%, #F97316 100%);
          box-shadow: 0 16px 38px rgba(225,29,72,.32); animation: lrbIn .6s cubic-bezier(.22,1,.36,1) both; }
        .lrb::before, .lrb::after { content: ''; position: absolute; border-radius: 50%; background: rgba(255,255,255,.12); pointer-events: none; }
        .lrb::before { width: 170px; height: 170px; top: -70px; right: -50px; animation: lrbFloat 8s ease-in-out infinite; }
        .lrb::after { width: 110px; height: 110px; bottom: -50px; left: -30px; animation: lrbFloat 10s ease-in-out -4s infinite; }
        @keyframes lrbIn { from { opacity: 0; transform: translateY(-14px) scale(.98); } to { opacity: 1; transform: none; } }
        @keyframes lrbFloat { 0%,100% { transform: translateY(0); } 50% { transform: translateY(14px); } }
        @keyframes lrbBeat { 0%,100% { transform: scale(1); } 14% { transform: scale(1.18); } 28% { transform: scale(1); } 42% { transform: scale(1.12); } }
        .lrb-top { position: relative; z-index: 1; display: flex; align-items: center; gap: .8rem; }
        .lrb-ico { flex: none; width: 46px; height: 46px; border-radius: 15px; background: rgba(255,255,255,.2); display: flex; align-items: center; justify-content: center; font-size: 1.45rem; animation: lrbBeat 2.4s ease-in-out infinite; }
        .lrb-title { margin: 0; font-family: 'Cormorant Garamond', serif; font-weight: 700; font-size: clamp(1.35rem, 5vw, 1.7rem); line-height: 1.15; }
        .lrb-body { position: relative; z-index: 1; margin: .7rem 0 0; font-size: .92rem; line-height: 1.55; font-weight: 500; opacity: .97; }
        .lrb-actions { position: relative; z-index: 1; display: flex; flex-wrap: wrap; gap: .55rem; margin-top: .95rem; }
        .lrb-btn { display: inline-flex; align-items: center; justify-content: center; gap: .4rem; min-height: 44px; padding: .6rem 1.05rem; border-radius: 14px; font-family: inherit; font-size: .84rem; font-weight: 800; text-decoration: none; cursor: pointer; border: none; transition: transform .15s; }
        .lrb-btn:active { transform: scale(.96); }
        .lrb-btn.main { background: #fff; color: #BE123C; box-shadow: 0 8px 20px rgba(0,0,0,.18); }
        .lrb-btn.ghost { background: rgba(255,255,255,.18); color: #fff; border: 1px solid rgba(255,255,255,.4); }
        @media (prefers-reduced-motion: reduce) { .lrb, .lrb::before, .lrb::after, .lrb-ico { animation: none; } }
      `}</style>
      <div className="lrb-top">
        <div className="lrb-ico" aria-hidden="true">🤝</div>
        <h2 className="lrb-title">{data.title}</h2>
      </div>
      <p className="lrb-body">{data.body}</p>
      <div className="lrb-actions">
        {phone && (
          <button type="button" className="lrb-btn main" onClick={copy}>
            {copied ? '✓ Numéro copié' : `📋 Copier le numéro ${data.paymentMethod ?? ''}`.trim()}
          </button>
        )}
        <Link href="/member/contributions" className="lrb-btn ghost">Mes cotisations</Link>
      </div>
    </section>
  );
}
