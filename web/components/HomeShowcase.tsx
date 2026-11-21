// web/components/HomeShowcase.tsx
//
// v2.1 — 🔁 PROJETS DYNAMIQUES : les 6 cartes écrites en dur (projets de Lelouma Community, affichés chez
//   TOUTES les associations) sont remplacées par <PublicProjectsSection />, alimentée par les vrais projets
//   de l'association (statuts réels, photo, avancement) — voir components/showcase/ et le module backend
//   public-showcase. Le texte du héros ne cite plus « la préfecture de Lélouma ». La section disparaît
//   s'il n'y a aucun projet à montrer.
//
// v2.0 — 🎨 THÈME CLAIR + ILLUSTRATION HUMAINE ANIMÉE : le bandeau bleu nuit (#06103A) devient un
//   héros clair teinté aux couleurs de l'association, avec une scène de personnages animés
//   (components/illustrations/onboarding-art.tsx → HeroArt). Barre de navigation claire
//   collante + bouton « Devenir membre » (≥ 560 px). Desktop : texte à gauche / illustration
//   à droite. Section « Projets en cours » et contenu inchangés. Variante sombre (.dark) prévue.
//
// v1.1 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
// Page d'accueil affichée aux visiteurs qui ont déjà vu l'onboarding (au lieu
// d'une redirection automatique vers /login).
'use client';

import Link from 'next/link';
import Image from 'next/image';
import { HeroArt, OnboardingArtStyles, lighten } from './illustrations/onboarding-art';
import PublicProjectsSection from './showcase/PublicProjectsSection';

interface HomeShowcaseProps {
  theme: {
    name: string;
    logoUrl: string | null;
    primary: string;
    secondary: string;
  };
}

export default function HomeShowcase({ theme }: HomeShowcaseProps) {
  return (
    <div className="hs-root">
      <OnboardingArtStyles />
      <style>{`
        .hs-root { font-family: 'DM Sans', sans-serif; min-height: 100vh; background: var(--bg-faf7f2, #FAF7F2); color: var(--fg-334155, #334155); }

        /* ── Nav ─────────────────────────────────────────────────────────── */
        .hs-nav {
          display: flex; align-items: center; justify-content: space-between;
          padding: 0.9rem 1.25rem; position: sticky; top: 0; z-index: 20;
          background: var(--bgw-90, rgba(255,255,255,0.9));
          backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
          border-bottom: 1px solid ${withAlpha(theme.primary, 0.1)};
        }
        .hs-nav-brand { display: flex; align-items: center; gap: 0.6rem; min-width: 0; }
        .hs-nav-logo { width: 38px; height: 38px; border-radius: 50%; overflow: hidden; background: var(--bg-ffffff, #fff); flex-shrink: 0; border: 2px solid var(--bg-ffffff, #fff); box-shadow: 0 0 0 2px ${withAlpha(theme.primary, 0.28)}; }
        .hs-nav-name { color: var(--fg-1e293b, #1E293B); font-weight: 800; font-size: 0.8rem; letter-spacing: 0.04em; text-transform: uppercase; max-width: 44vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .hs-nav-actions { display: flex; align-items: center; gap: 0.5rem; flex-shrink: 0; }
        .hs-nav-login { color: var(--fg-334155, #334155); font-size: 0.82rem; font-weight: 700; text-decoration: none; padding: 0.5rem 0.9rem; border-radius: 99px; transition: background 0.15s; }
        .hs-nav-login:hover { background: ${withAlpha(theme.primary, 0.08)}; }
        .hs-nav-join { display: none; background: linear-gradient(135deg, ${theme.primary}, ${theme.secondary}); color: #fff; font-size: 0.82rem; font-weight: 800; text-decoration: none; padding: 0.55rem 1.1rem; border-radius: 99px; box-shadow: 0 6px 18px ${withAlpha(theme.primary, 0.32)}; }
        @media (min-width: 560px) { .hs-nav-join { display: inline-block; } }

        /* ── Hero (clair, illustration humaine animée) ───────────────────── */
        .hs-hero {
          position: relative; overflow: hidden; padding: 2.2rem 1.25rem 5rem;
          background:
            radial-gradient(90% 70% at 90% 0%, ${withAlpha(theme.primary, 0.16)} 0%, transparent 60%),
            radial-gradient(80% 60% at 0% 70%, ${withAlpha(theme.secondary, 0.14)} 0%, transparent 60%),
            linear-gradient(180deg, ${lighten(theme.primary, 0.94)} 0%, var(--bg-faf7f2, #FAF7F2) 100%);
        }
        .dark .hs-hero {
          background:
            radial-gradient(90% 70% at 90% 0%, ${withAlpha(theme.primary, 0.26)} 0%, transparent 60%),
            radial-gradient(80% 60% at 0% 70%, ${withAlpha(theme.secondary, 0.2)} 0%, transparent 60%),
            linear-gradient(180deg, #0f172a 0%, var(--bg-faf7f2, #FAF7F2) 100%);
        }
        .hs-orb { position: absolute; border-radius: 50%; filter: blur(70px); pointer-events: none; }
        .hs-orb-1 { width: 380px; height: 380px; background: radial-gradient(circle, ${withAlpha(theme.primary, 0.22)} 0%, transparent 70%); top: -140px; right: -90px; animation: hsDrift1 20s ease-in-out infinite alternate; }
        .hs-orb-2 { width: 300px; height: 300px; background: radial-gradient(circle, ${withAlpha(theme.secondary, 0.2)} 0%, transparent 70%); bottom: -110px; left: -70px; animation: hsDrift2 24s ease-in-out infinite alternate; }
        @keyframes hsDrift1 { from { transform: translate(0,0); } to { transform: translate(-30px, 30px); } }
        @keyframes hsDrift2 { from { transform: translate(0,0); } to { transform: translate(25px, -20px); } }
        @media (prefers-reduced-motion: reduce) { .hs-orb-1, .hs-orb-2, .hs-btn-primary::after { animation: none; } .hs-reveal { animation: none !important; opacity: 1 !important; transform: none !important; } }

        .hs-hero-grid { position: relative; z-index: 2; max-width: 1080px; margin: 0 auto; display: grid; grid-template-columns: 1fr; gap: 1.5rem; align-items: center; }
        .hs-hero-inner { text-align: center; }
        .hs-hero-art { width: 100%; max-width: 520px; margin: 0 auto; aspect-ratio: 560 / 360; }
        .hs-hero-tag {
          display: inline-flex; align-items: center; gap: 0.4rem;
          background: ${withAlpha(theme.primary, 0.1)}; border: 1px solid ${withAlpha(theme.primary, 0.2)};
          border-radius: 99px; padding: 0.35rem 0.9rem; font-size: 0.7rem; font-weight: 800;
          letter-spacing: 0.06em; text-transform: uppercase; color: ${theme.primary};
          margin-bottom: 1.1rem;
        }
        .dark .hs-hero-tag { color: ${lighten(theme.primary, 0.55)}; }
        .hs-hero-title {
          font-family: 'Cormorant Garamond', serif; font-weight: 700; color: var(--fg-0f172a, #0F172A);
          font-size: clamp(2.1rem, 9vw, 3.6rem); line-height: 1.08; margin-bottom: 0.9rem;
        }
        .hs-hero-title em { font-style: normal; background: linear-gradient(120deg, ${theme.primary}, ${theme.secondary}); -webkit-background-clip: text; background-clip: text; color: transparent; }
        .hs-hero-desc { color: var(--fg-64748b, #64748B); font-size: 1rem; line-height: 1.7; max-width: 520px; margin: 0 auto 1.7rem; }
        .hs-hero-cta { display: flex; gap: 0.75rem; justify-content: center; flex-wrap: wrap; }
        .hs-btn-primary {
          position: relative; overflow: hidden;
          background: linear-gradient(135deg, ${theme.primary}, ${theme.secondary}); color: #fff; font-weight: 800; font-size: 0.92rem;
          padding: 0.9rem 1.7rem; border-radius: 16px; text-decoration: none;
          box-shadow: 0 10px 26px ${withAlpha(theme.primary, 0.36)}; transition: transform 0.15s, box-shadow 0.15s;
        }
        .hs-btn-primary::after { content: ''; position: absolute; top: 0; bottom: 0; width: 60px; left: -80px; background: linear-gradient(100deg, transparent, rgba(255,255,255,0.35), transparent); animation: hsShine 3.8s ease-in-out infinite; }
        @keyframes hsShine { 0%, 55% { left: -80px; } 100% { left: 120%; } }
        .hs-btn-primary:hover { transform: translateY(-2px); box-shadow: 0 14px 34px ${withAlpha(theme.primary, 0.48)}; }
        .hs-btn-ghost {
          background: var(--bg-ffffff, #fff); color: ${theme.primary}; font-weight: 800; font-size: 0.92rem;
          padding: 0.9rem 1.7rem; border-radius: 16px; text-decoration: none;
          border: 1.5px solid ${withAlpha(theme.primary, 0.35)};
          transition: background 0.15s;
        }
        .dark .hs-btn-ghost { color: ${lighten(theme.primary, 0.55)}; }
        .hs-btn-ghost:hover { background: ${withAlpha(theme.primary, 0.07)}; }

        @media (min-width: 900px) {
          .hs-nav { padding: 1rem 3.5rem; }
          .hs-hero { padding: 3.5rem 3.5rem 6.5rem; }
          .hs-hero-grid { grid-template-columns: 1.05fr 1fr; gap: 2.5rem; }
          .hs-hero-inner { text-align: left; }
          .hs-hero-desc { margin-left: 0; }
          .hs-hero-cta { justify-content: flex-start; }
          .hs-hero-art { max-width: 600px; }
        }

        .hs-wave { position: absolute; left: 0; right: 0; bottom: -1px; z-index: 1; line-height: 0; }
        .hs-wave svg { display: block; width: 100%; height: auto; }

        /* ── Footer ──────────────────────────────────────────────────────── */
        .hs-footer { text-align: center; padding: 2rem 1.5rem 3rem; font-size: 0.8rem; color: var(--fg-94a3b8, #94A3B8); }
        .hs-footer a { color: var(--fg-1d4ed8, #1D4ED8); font-weight: 700; text-decoration: none; }
        .hs-footer a:hover { text-decoration: underline; }

        .hs-reveal { opacity: 0; animation: hsFadeUp 0.65s cubic-bezier(.22,1,.36,1) forwards; }
        .hs-reveal.hd-1 { animation-delay: 0.05s; }
        .hs-reveal.hd-2 { animation-delay: 0.15s; }
        .hs-reveal.hd-3 { animation-delay: 0.25s; }
        @keyframes hsFadeUp { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: translateY(0); } }
      `}</style>

      <nav className="hs-nav">
        <div className="hs-nav-brand">
          <div className="hs-nav-logo">
            {theme.logoUrl && (
              <Image src={theme.logoUrl} alt={`Logo ${theme.name}`} width={38} height={38} style={{ objectFit: 'cover' }} unoptimized />
            )}
          </div>
          <span className="hs-nav-name">{theme.name}</span>
        </div>
        <div className="hs-nav-actions">
          <Link href="/login" className="hs-nav-login">Connexion</Link>
          <Link href="/signup" className="hs-nav-join">Devenir membre</Link>
        </div>
      </nav>

      <div className="hs-hero">
        <div className="hs-orb hs-orb-1" aria-hidden="true" />
        <div className="hs-orb hs-orb-2" aria-hidden="true" />
        <div className="hs-hero-grid">
          <div className="hs-hero-inner">
            <div className="hs-hero-tag hs-reveal">🌍 Bienvenue</div>
            <h1 className="hs-hero-title hs-reveal hd-1">Votre communauté,<br /><em>en action</em></h1>
            <p className="hs-hero-desc hs-reveal hd-2">
              Suivez les projets menés par {theme.name}, rejoignez la communauté et participez à son développement.
            </p>
            <div className="hs-hero-cta hs-reveal hd-3">
              <Link href="/signup" className="hs-btn-primary">Devenir membre</Link>
              <Link href="/login" className="hs-btn-ghost">Se connecter</Link>
            </div>
          </div>
          <div className="hs-hero-art hs-reveal hd-2">
            <HeroArt colors={{ primary: theme.primary, secondary: theme.secondary }} />
          </div>
        </div>
        <div className="hs-wave" aria-hidden="true">
          <svg viewBox="0 0 1440 80" preserveAspectRatio="none">
            <path d="M0,40 C240,80 480,0 720,20 C960,40 1200,80 1440,40 L1440,80 L0,80 Z" style={{ fill: 'var(--bg-faf7f2, #FAF7F2)' }} />
          </svg>
        </div>
      </div>

      <PublicProjectsSection theme={theme} />

      <footer className="hs-footer">
        © {new Date().getFullYear()} {theme.name} · <Link href="/mentions-legales">Mentions légales</Link>
      </footer>
    </div>
  );
}

function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16) || 0;
  const g = parseInt(clean.substring(2, 4), 16) || 0;
  const b = parseInt(clean.substring(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}