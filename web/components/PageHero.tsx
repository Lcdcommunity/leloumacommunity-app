// web/components/PageHero.tsx
//
// v2.1 — 📱 MODE COMPACT (prop optionnelle `compact`, défaut false → aucune page existante modifiée) :
//   sur mobile (< 768 px) réduit les marges, le titre et la vague du bandeau pour gagner ~100 px de
//   hauteur. Utilisé par la page de connexion pour que le formulaire tienne sans défilement.
//
// v2.0 — ☀️ THÈME CLAIR : le bandeau bleu nuit (#06103A) devient un bandeau clair teinté aux
//   couleurs de l'association (dégradé doux + halos), titre et fil d'Ariane en encre foncée.
//   Composant partagé : login, inscription, mentions légales / confidentialité et page équipe
//   passent en clair d'un seul coup. Variante sombre (.dark) conservée pour ceux qui choisissent
//   le mode Sombre dans Préférences. Aucune modification de props (rétro-compatible).
//
// v1.1 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
// Bandeau visuel réutilisable pour les pages publiques.
//
// v4 — Le sceau/logo est désormais dans la même rangée que le fil d'Ariane
//      (en haut à droite), au lieu d'un bloc séparé en dessous : supprime le
//      vide vertical inutile sur mobile et donne un vrai header en un coup
//      d'œil. Largeur de contenu et paddings révisés pour mieux respirer sur
//      grand écran (desktop) sans rester figés dans une colonne étroite.
import React from 'react';
import Link from 'next/link';

export interface HeroCrumb {
  label: string;
  href?: string;
}

interface PageHeroProps {
  crumbs: HeroCrumb[];
  title: string;
  description?: string;
  primaryColor?: string;
  secondaryColor?: string;
  waveColor?: string;
  logoUrl?: string | null;
  /** Bandeau réduit sur mobile (gagne de la hauteur). Défaut : false. */
  compact?: boolean;
}

export interface HeroSealProps {
  primaryColor?: string;
  secondaryColor?: string;
  logoUrl?: string | null;
  size?: number;
  opacity?: number;
}

export function HeroSeal({
  primaryColor = '#059669',
  secondaryColor = '#1A56DB',
  logoUrl = null,
  size = 52,
  opacity = 1,
}: HeroSealProps) {
  return (
    <div style={{ width: size, height: size, opacity, flexShrink: 0 }} aria-hidden="true">
      {logoUrl ? (
        <div style={{
          width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden',
          background: 'var(--bg-ffffff, #fff)', border: '2px solid #fff',
          boxShadow: `0 0 0 2px ${withAlpha(primaryColor, 0.28)}, 0 4px 14px ${withAlpha(primaryColor, 0.2)}`,
        }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </div>
      ) : (
        <svg width={size} height={size} viewBox="0 0 52 52" fill="none">
          <path d="M8 34 C 8 20, 16 10, 26 10" stroke={primaryColor} strokeWidth="1.4" strokeLinecap="round" opacity="0.85" />
          <path d="M44 34 C 44 20, 36 10, 26 10" stroke={primaryColor} strokeWidth="1.4" strokeLinecap="round" opacity="0.85" />
          <path d="M11 30 C 11 19, 18 11, 26 11" stroke={secondaryColor} strokeWidth="1" strokeLinecap="round" opacity="0.55" />
          <circle cx="26" cy="8" r="1.7" fill="#F87171" />
          <circle cx="16.5" cy="12.5" r="1.3" fill="#F87171" />
          <circle cx="35.5" cy="12.5" r="1.3" fill="#F87171" />
        </svg>
      )}
    </div>
  );
}

export default function PageHero({
  crumbs,
  title,
  description,
  primaryColor = '#059669',
  secondaryColor = '#1A56DB',
  waveColor = '#FAF7F2',
  logoUrl = null,
  compact = false,
}: PageHeroProps) {
  return (
    <div className={compact ? 'ph-hero ph-compact' : 'ph-hero'}>
      <style>{`
        .ph-hero {
          position: relative;
          background:
            radial-gradient(90% 90% at 92% 0%, ${withAlpha(primaryColor, 0.18)} 0%, transparent 62%),
            radial-gradient(80% 80% at 0% 100%, ${withAlpha(secondaryColor, 0.14)} 0%, transparent 62%),
            linear-gradient(180deg, ${lightenHex(primaryColor, 0.93)} 0%, ${lightenHex(primaryColor, 0.86)} 100%);
          overflow: hidden;
          padding: 2.25rem 1.5rem 5rem;
        }
        .dark .ph-hero { background: #06103A; }
        .dark .ph-crumbs { color: rgba(255,255,255,0.5); }
        .dark .ph-crumb-link { color: rgba(255,255,255,0.78); }
        .dark .ph-crumb-link:hover, .dark .ph-crumb-current, .dark .ph-title { color: #fff; }
        .dark .ph-crumb-sep { color: rgba(255,255,255,0.3); }
        .dark .ph-title { text-shadow: 0 4px 30px rgba(0,0,0,0.4); }
        .dark .ph-desc { color: rgba(255,255,255,0.68); }
        .ph-orb { position: absolute; border-radius: 50%; filter: blur(90px); pointer-events: none; }
        .ph-orb-1 {
          width: 420px; height: 420px;
          background: radial-gradient(circle, ${withAlpha(primaryColor, 0.35)} 0%, transparent 70%);
          top: -140px; right: -80px;
          animation: phDrift1 18s ease-in-out infinite alternate;
        }
        .ph-orb-2 {
          width: 340px; height: 340px;
          background: radial-gradient(circle, ${withAlpha(secondaryColor, 0.28)} 0%, transparent 70%);
          bottom: -120px; left: -60px;
          animation: phDrift2 22s ease-in-out infinite alternate;
        }
        @keyframes phDrift1 { from { transform: translate(0,0); } to { transform: translate(-30px, 30px); } }
        @keyframes phDrift2 { from { transform: translate(0,0); } to { transform: translate(20px, -20px); } }
        @media (prefers-reduced-motion: reduce) {
          .ph-orb-1, .ph-orb-2 { animation: none; }
          .ph-reveal { animation: none !important; opacity: 1 !important; transform: none !important; }
        }

        .ph-inner { position: relative; z-index: 2; max-width: 960px; margin: 0 auto; }

        /* ── Rangée de tête : fil d'Ariane à gauche, sceau/logo à droite ── */
        .ph-topbar {
          display: flex; align-items: center; justify-content: space-between;
          gap: 1rem; margin-bottom: 1.5rem;
        }
        .ph-crumbs {
          display: flex; align-items: center; flex-wrap: wrap; gap: 0.4rem;
          font-family: 'DM Sans', sans-serif;
          font-size: 0.75rem; font-weight: 700; letter-spacing: 0.03em;
          color: #64748B;
        }
        .ph-crumb-link { color: #475569; text-decoration: none; }
        .ph-crumb-link:hover { color: ${primaryColor}; }
        .ph-crumb-sep { color: #94A3B8; }
        .ph-crumb-current { color: #0F172A; }

        .ph-title {
          font-family: 'Cormorant Garamond', serif; font-weight: 700;
          font-size: clamp(2.1rem, 5.5vw, 3.4rem); color: #0F172A; line-height: 1.05;
          letter-spacing: -0.01em;
          margin-bottom: 0.6rem;
        }
        .ph-desc {
          font-family: 'DM Sans', sans-serif; font-size: 0.95rem;
          color: #475569; max-width: 560px; line-height: 1.65;
        }

        .ph-reveal { animation: phFadeUp 0.6s cubic-bezier(.22,1,.36,1) both; }
        .ph-reveal.ph-delay-1 { animation-delay: 0.08s; }
        @keyframes phFadeUp { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }

        .ph-wave { position: absolute; left: 0; right: 0; bottom: -1px; z-index: 1; line-height: 0; }
        .ph-wave svg { display: block; width: 100%; height: auto; }

        @media (max-width: 767px) {
          .ph-compact { padding: 0.9rem 1.25rem 2.6rem; }
          .ph-compact .ph-topbar { margin-bottom: 0.45rem; }
          .ph-compact .ph-title { font-size: 1.65rem; margin-bottom: 0.2rem; }
          .ph-compact .ph-desc { font-size: 0.8rem; line-height: 1.45; }
          .ph-compact .ph-orb { display: none; }
        }
        @media (min-width: 768px) {
          .ph-hero { padding: 3rem 2.5rem 6rem; }
        }
        @media (min-width: 1200px) {
          .ph-hero { padding: 3.5rem 3rem 7rem; }
          .ph-inner { max-width: 1080px; }
        }
      `}</style>

      <div className="ph-orb ph-orb-1" aria-hidden="true" />
      <div className="ph-orb ph-orb-2" aria-hidden="true" />

      <div className="ph-inner">
        <div className="ph-topbar">
          <nav className="ph-crumbs" aria-label="Fil d'Ariane">
            {crumbs.map((c, i) => (
              <React.Fragment key={`${c.label}-${i}`}>
                {i > 0 && <span className="ph-crumb-sep">/</span>}
                {c.href ? (
                  <Link href={c.href} className="ph-crumb-link">{c.label}</Link>
                ) : (
                  <span className="ph-crumb-current">{c.label}</span>
                )}
              </React.Fragment>
            ))}
          </nav>

          <HeroSeal primaryColor={primaryColor} secondaryColor={secondaryColor} logoUrl={logoUrl} size={compact ? 38 : 48} />
        </div>

        <h1 className="ph-title ph-reveal">{title}</h1>
        {description && <p className="ph-desc ph-reveal ph-delay-1">{description}</p>}
      </div>

      <div className="ph-wave" aria-hidden="true">
        <svg viewBox="0 0 1440 80" preserveAspectRatio="none">
          <path d="M0,40 C240,80 480,0 720,20 C960,40 1200,80 1440,40 L1440,80 L0,80 Z" fill={waveColor} />
        </svg>
      </div>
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
function lightenHex(hex: string, t: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((x) => x + x).join('') : clean;
  const f = (i: number) => {
    const v = parseInt(full.substring(i, i + 2), 16);
    return Math.round((Number.isFinite(v) ? v : 0) + (255 - (Number.isFinite(v) ? v : 0)) * t);
  };
  return `rgb(${f(0)}, ${f(2)}, ${f(4)})`;
}
