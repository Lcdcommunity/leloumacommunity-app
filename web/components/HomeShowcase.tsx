// web/components/HomeShowcase.tsx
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
// d'une redirection automatique vers /login). Contenu de la section "Projets"
// INVENTÉ à la demande de Doniko en attendant de vraies données — structuré
// pour qu'une vraie photo (Cloudinary) puisse remplacer l'icône dès qu'elle
// existe (champ photoUrl, actuellement toujours absent).
'use client';

import Link from 'next/link';
import Image from 'next/image';
import { HeroArt, OnboardingArtStyles, lighten } from './illustrations/onboarding-art';

interface HomeShowcaseProps {
  theme: {
    name: string;
    logoUrl: string | null;
    primary: string;
    secondary: string;
  };
}

interface Project {
  id: string;
  title: string;
  category: string;
  status: 'En cours' | 'À venir' | 'Terminé';
  description: string;
  photoUrl?: string | null;
  icon: 'book' | 'water' | 'tree' | 'health' | 'leaf' | 'shield';
}

// ⚠️ Contenu inspiré des vrais projets de l'association (ex. "Lélouma Verte — Un jeune,
// un arbre", en cours) — formulé de façon générale, sans citer un village en particulier,
// pour couvrir l'ensemble des communes de la préfecture. À ajuster librement depuis la
// console d'administration au fur et à mesure de l'avancement réel des projets.
const PROJECTS: Project[] = [
  {
    id: 'ecoles',
    title: 'Réhabilitation des écoles dans le besoin',
    category: 'Éducation',
    status: 'En cours',
    description: "Rénovation des salles de classe et équipement en mobilier scolaire dans les établissements les plus vétustes de la préfecture, pour améliorer durablement les conditions d'apprentissage des enfants de Lélouma.",
    icon: 'book',
  },
  {
    id: 'eau-potable',
    title: 'Point d\'eau potable aux villages reculés de Lélouma',
    category: 'Infrastructure',
    status: 'En cours',
    description: "Forage et installation de points d'eau potable dans les villages les plus isolés de la préfecture, pour réduire les distances de collecte et sécuriser durablement l'accès à l'eau des familles.",
    icon: 'water',
  },
  {
    id: 'lelouma-verte',
    title: 'Lélouma Verte — Un jeune, un arbre',
    category: 'Environnement',
    status: 'En cours',
    description: "Reboisement des têtes de source menacées et plantation d'arbres fruitiers dans les écoles primaires : chaque élève plante et entretient son propre arbre, pour ancrer une véritable culture de protection de la nature dès le plus jeune âge.",
    icon: 'tree',
  },
  {
    id: 'centre-sante',
    title: 'Appui au centre de santé communautaire',
    category: 'Santé',
    status: 'À venir',
    description: "Dotation en matériel médical de première nécessité et appui logistique pour améliorer la prise en charge des soins de base dans les centres de santé des sous-préfectures de Lélouma.",
    icon: 'health',
  },
  {
    id: 'ressources-naturelles',
    title: 'Comment protéger nos ressources naturelles ?',
    category: 'Sensibilisation',
    status: 'À venir',
    description: "Campagne de sensibilisation communautaire sur la préservation des forêts, des sols et des cours d'eau de la préfecture, pour construire une prise de conscience collective durable.",
    icon: 'leaf',
  },
  {
    id: 'protection-jeunes-filles',
    title: 'Protection et éducation des jeunes filles',
    category: 'Protection',
    status: 'À venir',
    description: "Programme de sensibilisation en milieu scolaire pour l'épanouissement, la protection et le maintien des jeunes filles de la préfecture dans leur parcours éducatif.",
    icon: 'shield',
  },
];

function ProjectIcon({ type }: { type: Project['icon'] }) {
  const common = { width: 26, height: 26, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  if (type === 'book') return (
    <svg {...common}><path d="M4 4.5A2.5 2.5 0 016.5 2H20v17H6.5A2.5 2.5 0 004 21.5v-17z" /><path d="M4 19.5A2.5 2.5 0 016.5 17H20" /></svg>
  );
  if (type === 'water') return (
    <svg {...common}><path d="M12 2s7 8.5 7 13a7 7 0 01-14 0c0-4.5 7-13 7-13z" /></svg>
  );
  if (type === 'tree') return (
    <svg {...common}><path d="M12 22v-7" /><path d="M12 15c-3.5 0-6-2.5-6-5.5S8.5 3 12 3s6 2.5 6 5.5S15.5 15 12 15z" /></svg>
  );
  if (type === 'leaf') return (
    <svg {...common}><path d="M5 21c8 0 14-6 14-14V5h-2C9 5 5 11 5 19v2z" /><path d="M5 21c3-6 6-9 12-12" /></svg>
  );
  if (type === 'shield') return (
    <svg {...common}><path d="M12 3l7 3v6c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6l7-3z" /><path d="M9 12l2 2 4-4" /></svg>
  );
  return (
    <svg {...common}><path d="M4 12h3l2-5 4 10 2-5h5" /></svg>
  );
}

const STATUS_COLORS: Record<Project['status'], { bg: string; text: string }> = {
  'En cours': { bg: 'var(--bg-dcfce7, #DCFCE7)', text: 'var(--fg-166534, #166534)' },
  'À venir': { bg: 'var(--bg-fef3c7, #FEF3C7)', text: 'var(--fg-92400e, #92400E)' },
  'Terminé': { bg: 'var(--bg-e0e7ff, #E0E7FF)', text: 'var(--fg-3730a3, #3730A3)' },
};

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

        /* ── Section Projets ─────────────────────────────────────────────── */
        .hs-projects { max-width: 1080px; margin: 0.5rem auto 0; padding: 0 1.5rem 4rem; position: relative; z-index: 3; }
        .hs-projects-head { text-align: center; margin-bottom: 2rem; }
        .hs-projects-kicker { font-size: 0.72rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--fg-1d4ed8, #1D4ED8); margin-bottom: 0.5rem; }
        .hs-projects-title { font-family: 'Cormorant Garamond', serif; font-weight: 700; font-size: clamp(1.7rem, 4vw, 2.3rem); color: var(--fg-0f172a, #0F172A); }

        .hs-grid { display: grid; grid-template-columns: 1fr; gap: 1.1rem; }
        @media (min-width: 620px) { .hs-grid { grid-template-columns: repeat(2, 1fr); } }
        @media (min-width: 960px) { .hs-grid { grid-template-columns: repeat(3, 1fr); gap: 1.3rem; } }

        .hs-card {
          background: var(--bg-ffffff, #fff); border-radius: 20px; padding: 1.4rem 1.3rem;
          box-shadow: 0 8px 28px rgba(15,23,42,0.07); border: 1px solid var(--bd-eef1f5, #EEF1F5);
          transition: transform 0.25s cubic-bezier(.22,1,.36,1), box-shadow 0.25s;
        }
        .hs-card:hover { transform: translateY(-5px); box-shadow: 0 16px 40px rgba(15,23,42,0.12); }

        .hs-card-icon {
          width: 46px; height: 46px; border-radius: 13px; display: flex; align-items: center; justify-content: center;
          background: linear-gradient(135deg, ${theme.primary}, ${theme.secondary}); color: #fff;
          margin-bottom: 0.9rem;
        }
        .hs-card-status {
          display: inline-block; font-size: 0.65rem; font-weight: 800; letter-spacing: 0.04em;
          text-transform: uppercase; padding: 0.22rem 0.6rem; border-radius: 99px; margin-bottom: 0.6rem;
        }
        .hs-card-title { font-size: 0.95rem; font-weight: 800; color: var(--fg-0f172a, #0F172A); line-height: 1.35; margin-bottom: 0.4rem; }
        .hs-card-category { font-size: 0.7rem; font-weight: 700; color: var(--fg-64748b, #64748B); text-transform: uppercase; letter-spacing: 0.03em; margin-bottom: 0.6rem; }
        .hs-card-desc {
          font-size: 0.8rem; line-height: 1.55; color: var(--fg-64748b, #64748B);
          display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden;
        }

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
              Suivez les projets menés par {theme.name} pour la préfecture de Lélouma, rejoignez la communauté et participez à son développement.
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

      <div className="hs-projects">
        <div className="hs-projects-head">
          <div className="hs-projects-kicker">Nos actions</div>
          <div className="hs-projects-title">Projets en cours</div>
        </div>
        <div className="hs-grid">
          {PROJECTS.map((p, i) => {
            const statusColor = STATUS_COLORS[p.status];
            return (
              <div key={p.id} className="hs-card hs-reveal" style={{ animationDelay: `${0.1 + i * 0.08}s` }}>
                <div className="hs-card-icon"><ProjectIcon type={p.icon} /></div>
                <span className="hs-card-status" style={{ background: statusColor.bg, color: statusColor.text }}>{p.status}</span>
                <div className="hs-card-category">{p.category}</div>
                <div className="hs-card-title">{p.title}</div>
                <div className="hs-card-desc">{p.description}</div>
              </div>
            );
          })}
        </div>
      </div>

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