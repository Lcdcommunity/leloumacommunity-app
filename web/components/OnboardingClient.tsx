// web/components/OnboardingClient.tsx
//
// v4.0.0 — 🎨 THÈME CLAIR + ILLUSTRATIONS HUMAINES ANIMÉES : fini le fond bleu nuit (#06103A) et
//   les icônes filaires quasi invisibles. Chaque slide affiche désormais une scène vectorielle
//   animée avec des personnages diversifiés (components/illustrations/onboarding-art.tsx),
//   recolorée avec les couleurs de l'association (primary / secondary), sur un fond clair teinté.
//   Mobile : illustration en haut + panneau blanc arrondi qui monte du bas ; desktop (≥ 900 px) :
//   texte à gauche, grande illustration à droite. L'entrée de l'illustration glisse dans le sens
//   de la navigation. Mode Sombre (choix dans Préférences) : variante sombre dédiée.
//   Le sceau filigrane (HeroSeal) est retiré de cet écran : sur fond clair il ressemblait à un
//   artefact ; l'identité passe par le logo + les couleurs de l'association.
//   [INTACT] textes, swipe, flèches clavier, retour, « Passer », CTA finale, SEEN_KEY, vitrine
//   HomeShowcase si déjà vu, chargement du thème de l'association.
//
//
// v3.2 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
// v3.1.0 — Ajout d'un sceau décoratif discret (composant partagé HeroSeal, importé
//          depuis PageHero.tsx — pas de duplication de SVG) en filigrane dans la
//          zone haute du hero, pour un echo visuel léger avec les autres pages
//          (mentions légales, bio, login, signup) sans dupliquer tout un bandeau.
//          Reste constant à travers les slides (posé hors de la boucle de slides,
//          contrairement à l'icône décorative qui change à chaque slide).
//
// Tout le reste de ce fichier (v2.1.0 et versions précédentes) est strictement
// inchangé — voir le changelog complet plus bas.
//
// v2.1.0 — Mise en page desktop dédiée (responsive complet)
//
// CHANGELOG v2.1.0 (vs v2.0.0) :
// - [DESKTOP] Ajout d'un point de rupture @media (min-width: 900px) : le bloc de
//        texte (tag/titre/description/points/bouton) est désormais centré
//        verticalement dans l'espace disponible au lieu de rester plaqué en
//        bas comme sur mobile. L'icône décorative est repositionnée à droite
//        de l'écran, formant une mise en page "split" texte/illustration
//        classique en desktop, au lieu de rester centrée et minuscule au-dessus
//        d'un immense vide. Le dégradé de contraste (.ob-overlay) est ajusté
//        en conséquence (accent gauche→droite) pour rester lisible avec un
//        texte recentré plutôt qu'en bas d'écran. Les boutons ont une largeur
//        maximale sur desktop au lieu de s'étirer sur toute la largeur.
// - [INTACT] Aucune règle en dessous de 900px n'est modifiée : le rendu mobile
//        (plein écran type app, texte en bas, boutons pleine largeur) reste
//        strictement identique à la v2.0.0.
//
// v2.0.0 — Page dynamisée par association (multi-tenant) : texte, logo et couleurs
//          ne sont plus figés sur l'identité Lélouma
//
// CHANGELOG v2.0.0 (vs v1.0.4) :
// - [DYNAMIQUE] Nom et logo chargés via api.getPublicTheme(domain, code), même
//        convention que login/signup/verify-email/logout. Hors association
//        résolue (Grand Chef, ou domaine sans thème configuré) : nom 'Grand Chef',
//        logo absent (cercle vide dans l'en-tête, comme sur les autres pages).
// - [CONTENU] Texte de la 1ʳᵉ slide généralisé : ne mentionne plus "Lélouma
//        Communauté pour le Développement" ni "Léloumiens" (démonyme spécifique
//        à Lélouma) — le nom de l'association est déjà affiché dynamiquement dans
//        l'en-tête juste au-dessus, pas besoin de le répéter dans le texte.
// - [VISUEL] Les 6 photos Peulh/Fulani du Fouta Djallon (choisies intentionnellement
//        pour Lélouma en v1.0.3, sur indication explicite à l'époque) sont retirées.
//        Remplacées par un fond dégradé utilisant les couleurs de thème de
//        l'association (primary/secondary) + une icône ligne décorative par slide.
//        Aucune photo de personnes : plus aucune représentation ethnique implicite
//        pour les associations qui ne sont pas Lélouma. Le fond se recolore donc
//        automatiquement selon l'identité de chaque association, sans dépendre
//        d'un jeu de photos à sélectionner à la main pour chacune.
// - [NETTOYAGE] Clé localStorage renommée lcd_onboarding_v1 → onboarding_seen_v1
//        (nom générique ; aucun impact fonctionnel, le localStorage est déjà
//        cloisonné par domaine par le navigateur, donc aucune collision possible
//        entre associations).
// - [INTACT] Navigation swipe/clavier, points de progression, bouton "Passer",
//        CTA finale (Se connecter / Créer un compte), timing d'animation : tous
//        strictement inchangés.
//
// v1.0.4 — Fix recadrage photos (trop zoomées) + ajout flèche retour
// v1.0.3 — Photos de couverture remplacées par de l'imagerie Peulh/Fulani authentique
// v1.0.2 — Correction libellé + photos de couverture (toutes vérifiées individuellement)
// v1.0.1 — Fix lint : setState synchrone dans un effect (react-hooks/set-state-in-effect)
// v1.0.0 — Onboarding / Présentation slides (public, aucune authentification requise)
//
// FONCTIONNEMENT :
//   • Premier accès → affiche les 6 slides puis propose « Se connecter » / « Créer un compte »
//   • Visites suivantes → redirige directement vers /login (mémorisé via localStorage)
//   • Swipe gauche/droite sur mobile pour naviguer entre les slides
//   • Bouton « Passer » (top-right) pour sauter directement vers /login
//
// v3.0.0 — Déplacé depuis app/page.tsx : ce composant reste 'use client' à
//          l'identique (rien ci-dessous n'a changé), app/page.tsx ne fait
//          plus que générer les métadonnées SEO puis rendre ce composant.

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { api } from '../lib/api-client';
import HomeShowcase from './HomeShowcase';
import { OnboardingArt, OnboardingArtStyles, alpha, lighten, type OnboardingScene } from './illustrations/onboarding-art';

// ─── Clé localStorage ────────────────────────────────────────────────────────
const SEEN_KEY = 'onboarding_seen_v1';

// ─── Slides (une illustration humaine animée par slide — voir illustrations/onboarding-art.tsx) ──
const SLIDES: Array<{ id: number; scene: OnboardingScene; tag: string; title: string; desc: string }> = [
  {
    id: 0,
    scene: 'welcome',
    tag: '🌍 Bienvenue',
    title: 'Votre communauté,\npartout dans le monde',
    desc: 'Cette communauté réunit tous ses membres de la diaspora et du pays en un espace numérique unique et sécurisé.',
  },
  {
    id: 1,
    scene: 'projects',
    tag: '🏗️ Projets',
    title: 'Construisons\nl\'avenir ensemble',
    desc: 'Suivez et soutenez les projets de développement pour votre région : écoles, centres de santé, infrastructures rurales, eau potable...',
  },
  {
    id: 2,
    scene: 'contributions',
    tag: '💳 Cotisations',
    title: 'Cotisez facilement,\nen toute transparence',
    desc: 'Réglez vos cotisations annuelles en ligne, consultez votre historique de paiements et obtenez votre carte de membre active.',
  },
  {
    id: 3,
    scene: 'events',
    tag: '🎉 Événements',
    title: 'Ne manquez\naucun rendez-vous',
    desc: 'Assemblées générales, réunions d\'antenne, fêtes communautaires : retrouvez tous les événements au même endroit.',
  },
  {
    id: 4,
    scene: 'news',
    tag: '📰 Actualités',
    title: 'Toujours informé\ndes nouvelles',
    desc: 'Annonces importantes, résultats de projets, nouvelles de la communauté : l\'information circule librement pour tous les membres.',
  },
  {
    id: 5,
    scene: 'elections',
    tag: '🗳️ Élections',
    title: 'Votre voix\ncompte vraiment',
    desc: 'Participez aux votes et aux élections de vos représentants. La démocratie participative est au cœur de notre association.',
  },
];

// ─── Composant ───────────────────────────────────────────────────────────────
export default function OnboardingClient() {
  const router = useRouter();
  const [mounted, setMounted]   = useState(false);
  const [alreadySeen, setAlreadySeen] = useState(false);
  const [slide, setSlide]       = useState(0);
  const [dir, setDir]           = useState<1 | -1>(1); // sens de la dernière navigation (animation d'entrée)
  const touchStartX             = useRef<number | null>(null);

  const [theme, setTheme] = useState<{
    name: string;
    logoUrl: string | null;
    primary: string;
    secondary: string;
  }>({
    name: 'AssoGlobal',
    logoUrl: null,
    primary: '#2563EB',
    secondary: '#059669',
  });

  // ── Vérification : onboarding déjà vu ? Affiche alors la vitrine d'accueil (HomeShowcase). ──
  useEffect(() => {
    let seen = false;
    try {
      seen = typeof localStorage !== 'undefined' && localStorage.getItem(SEEN_KEY) === 'true';
    } catch { /* SSR / incognito */ }
    queueMicrotask(() => {
      if (seen) setAlreadySeen(true);
      setMounted(true);
    });
  }, []);

  // ── Charge l'identité (nom + logo + couleurs) de l'association résolue par
  //    le domaine/code courant — même convention que login/signup/logout. ──
  useEffect(() => {
    const fetchTheme = async () => {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const codeParam = urlParams.get('code') || undefined;
        const domainParam = urlParams.get('domain') || undefined;
        const currentDomain = !codeParam && !domainParam ? window.location.hostname : undefined;

        if (currentDomain === 'localhost' || currentDomain === 'votre-domaine-principal.com') {
          return;
        }

        const data = await api.getPublicTheme(domainParam || currentDomain, codeParam);
        if (data) {
          setTheme({
            name: data.name,
            logoUrl: data.logoUrl || null,
            primary: data.themeColors?.primary || '#2563EB',
            secondary: data.themeColors?.secondary || '#059669',
          });
        }
      } catch (err) {
        console.warn('Thème personnalisé non trouvé.', err);
      }
    };
    fetchTheme();
  }, []);

  // ── Mémorise l'onboarding comme vu ───────────────────────────────────────
  const markSeen = useCallback(() => {
    try { localStorage.setItem(SEEN_KEY, 'true'); } catch { /* ignore */ }
  }, []);

  // ── Navigation ────────────────────────────────────────────────────────────
  const goTo   = useCallback((i: number) => { if (i !== slide) { setDir(i > slide ? 1 : -1); setSlide(i); } }, [slide]);
  const goNext = useCallback(() => { if (slide < SLIDES.length - 1) { setDir(1);  setSlide(s => s + 1); } }, [slide]);
  const goPrev = useCallback(() => { if (slide > 0)                 { setDir(-1); setSlide(s => s - 1); } }, [slide]);

  const skipToLogin = useCallback(() => { markSeen(); router.push('/login'); }, [markSeen, router]);

  // ── Swipe mobile ──────────────────────────────────────────────────────────
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  }, []);

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(dx) < 50) return;
    if (dx < 0) goNext();
    else        goPrev();
  }, [goNext, goPrev]);

  // ── Touches clavier ───────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft')  goPrev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNext, goPrev]);

  if (!mounted) return null;
  if (alreadySeen) return <HomeShowcase theme={theme} />;

  const isLast  = slide === SLIDES.length - 1;
  const current = SLIDES[slide];
  const P = theme.primary;
  const S = theme.secondary;

  return (
    <>
      <OnboardingArtStyles />
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=DM+Sans:wght@400;500;600;700;800&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        html, body { height: 100%; overflow: hidden; }

        /* ══ Racine : scène claire teintée aux couleurs de l'association ═════ */
        .ob-root {
          font-family: 'DM Sans', sans-serif;
          position: fixed; inset: 0;
          background:
            radial-gradient(120% 80% at 85% -10%, ${alpha(P, 0.16)} 0%, transparent 60%),
            radial-gradient(100% 70% at -10% 60%, ${alpha(S, 0.14)} 0%, transparent 60%),
            linear-gradient(180deg, ${lighten(P, 0.94)} 0%, #ffffff 100%);
          overflow: hidden;
          touch-action: pan-y;
          color: var(--fg-0f172a, #0F172A);
        }
        .dark .ob-root {
          background:
            radial-gradient(120% 80% at 85% -10%, ${alpha(P, 0.28)} 0%, transparent 60%),
            radial-gradient(100% 70% at -10% 60%, ${alpha(S, 0.22)} 0%, transparent 60%),
            linear-gradient(180deg, #0f172a 0%, #111b30 100%);
        }

        /* Bulles décoratives qui dérivent doucement */
        .ob-bubble { position: absolute; border-radius: 50%; pointer-events: none; filter: blur(2px); }
        .ob-bubble-a { width: 220px; height: 220px; top: 12%; right: -70px; background: ${alpha(P, 0.10)}; animation: ob-drift 11s ease-in-out infinite alternate; }
        .ob-bubble-b { width: 150px; height: 150px; top: 40%; left: -50px; background: ${alpha(S, 0.12)}; animation: ob-drift 14s ease-in-out -4s infinite alternate; }
        @keyframes ob-drift { from { transform: translate(0,0) scale(1); } to { transform: translate(-18px, 22px) scale(1.12); } }

        /* ══ Interface (colonne : en-tête · illustration · panneau) ══════════ */
        .ob-ui {
          position: absolute; inset: 0; z-index: 2;
          display: flex; flex-direction: column;
          padding-top: max(env(safe-area-inset-top, 0px), 1.1rem);
        }

        /* ── Header ───────────────────────────────────────────────────────── */
        .ob-header {
          display: flex; align-items: center; justify-content: space-between;
          padding: 0.4rem 1.25rem 0;
          flex-shrink: 0;
        }
        .ob-logo-row { display: flex; align-items: center; gap: 0.55rem; min-width: 0; }
        .ob-back-btn {
          display: inline-flex; align-items: center; justify-content: center;
          width: 34px; height: 34px; border-radius: 50%; flex-shrink: 0;
          background: var(--bg-ffffff, #fff);
          border: 1px solid ${alpha(P, 0.18)};
          color: var(--fg-0f172a, #0F172A);
          cursor: pointer;
          box-shadow: 0 4px 14px ${alpha(P, 0.14)};
          transition: transform .15s, box-shadow .15s;
          animation: ob-back-pop 0.25s cubic-bezier(.22,1,.36,1) both;
        }
        .ob-back-btn:hover { box-shadow: 0 6px 18px ${alpha(P, 0.24)}; }
        .ob-back-btn:active { transform: scale(0.92); }
        @keyframes ob-back-pop { from { opacity: 0; transform: scale(0.7); } to { opacity: 1; transform: scale(1); } }
        .ob-logo-wrap {
          width: 40px; height: 40px; border-radius: 50%;
          overflow: hidden; background: var(--bg-ffffff, #fff); flex-shrink: 0;
          border: 2px solid var(--bg-ffffff, #fff);
          box-shadow: 0 0 0 2px ${alpha(P, 0.28)}, 0 6px 16px ${alpha(P, 0.18)};
        }
        .ob-brand {
          font-size: 0.72rem; font-weight: 800; line-height: 1.25;
          letter-spacing: 0.06em; text-transform: uppercase;
          color: var(--fg-1e293b, #1E293B);
          max-width: 46vw; overflow: hidden; text-overflow: ellipsis;
        }
        .ob-skip-btn {
          background: var(--bg-ffffff, #fff);
          border: 1px solid ${alpha(P, 0.2)};
          border-radius: 99px; padding: 0.45rem 1.05rem;
          font-family: 'DM Sans', sans-serif;
          font-size: 0.75rem; font-weight: 700;
          color: var(--fg-334155, #334155);
          cursor: pointer;
          box-shadow: 0 4px 14px ${alpha(P, 0.10)};
          transition: transform .15s, box-shadow .2s;
        }
        .ob-skip-btn:hover { box-shadow: 0 6px 18px ${alpha(P, 0.2)}; }
        .ob-skip-btn:active { transform: scale(0.97); }

        /* ── Zone illustration ────────────────────────────────────────────── */
        .ob-art {
          position: relative; flex: 1 1 auto; min-height: 0;
          display: flex; align-items: center; justify-content: center;
          padding: 0.4rem 0.75rem 0;
        }
        .ob-art-inner {
          width: min(100%, 520px); height: 100%; max-height: 440px;
          animation: ob-art-in 0.6s cubic-bezier(.22,1,.36,1) both;
        }
        @keyframes ob-art-in {
          from { opacity: 0; transform: translateX(calc(var(--ob-dx, 1) * 38px)) scale(0.94); }
          to   { opacity: 1; transform: translateX(0) scale(1); }
        }

        /* ── Panneau (carte blanche qui monte du bas sur mobile) ──────────── */
        .ob-sheet {
          position: relative; flex-shrink: 0;
          background: var(--bg-ffffff, #fff);
          border-radius: 30px 30px 0 0;
          padding: 1.5rem 1.6rem max(env(safe-area-inset-bottom, 0px), 1.4rem);
          box-shadow: 0 -14px 44px ${alpha(P, 0.16)};
        }
        .ob-sheet::before {
          content: ''; position: absolute; top: 9px; left: 50%; width: 38px; height: 4px;
          margin-left: -19px; border-radius: 99px; background: ${alpha(P, 0.18)};
        }
        .ob-body { animation: ob-slide-up 0.42s cubic-bezier(.22,1,.36,1) both; }
        @keyframes ob-slide-up { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: translateY(0); } }

        .ob-tag {
          display: inline-flex; align-items: center; gap: 0.3rem;
          background: ${alpha(P, 0.10)};
          border: 1px solid ${alpha(P, 0.2)};
          border-radius: 99px; padding: 0.28rem 0.85rem;
          font-size: 0.68rem; font-weight: 800;
          letter-spacing: 0.08em; text-transform: uppercase;
          color: ${P}; margin: 0.5rem 0 0.75rem;
        }
        .dark .ob-tag { color: ${lighten(P, 0.55)}; }

        .ob-title {
          font-family: 'Cormorant Garamond', serif;
          font-size: clamp(1.9rem, 8.6vw, 2.6rem);
          font-weight: 700; line-height: 1.08;
          letter-spacing: -0.015em; white-space: pre-line;
          color: var(--fg-0f172a, #0F172A); margin-bottom: 0.65rem;
        }
        .ob-desc {
          font-size: 0.86rem; font-weight: 500;
          color: var(--fg-64748b, #64748B); line-height: 1.65;
          max-width: 420px; margin-bottom: 1.2rem;
        }

        /* ── Points de progression ─────────────────────────────────────────── */
        .ob-dots { display: flex; align-items: center; gap: 5px; margin-bottom: 1.1rem; }
        .ob-dot { height: 5px; border-radius: 99px; cursor: pointer; transition: width .38s cubic-bezier(.22,1,.36,1), background .38s; }
        .ob-dot-on  { width: 30px; background: linear-gradient(90deg, ${P}, ${S}); }
        .ob-dot-off { width: 8px;  background: ${alpha(P, 0.2)}; }
        .ob-dot-off:hover { background: ${alpha(P, 0.4)}; }

        /* ── Boutons ───────────────────────────────────────────────────────── */
        .ob-btn-next, .ob-btn-login {
          width: 100%; height: 54px;
          background: linear-gradient(135deg, ${P}, ${S}); color: #fff;
          border: none; border-radius: 16px;
          font-family: 'DM Sans', sans-serif;
          font-size: 0.97rem; font-weight: 800;
          cursor: pointer; letter-spacing: 0.01em;
          display: flex; align-items: center; justify-content: center; gap: 0.55rem;
          box-shadow: 0 10px 26px ${alpha(P, 0.38)};
          transition: transform .16s, box-shadow .16s;
          text-decoration: none; position: relative; overflow: hidden;
        }
        .ob-btn-next::after, .ob-btn-login::after {
          content: ''; position: absolute; top: 0; bottom: 0; width: 60px; left: -80px;
          background: linear-gradient(100deg, transparent, rgba(255,255,255,0.35), transparent);
          animation: ob-shine 3.8s ease-in-out infinite;
        }
        @keyframes ob-shine { 0%, 55% { left: -80px; } 100% { left: 120%; } }
        .ob-btn-next:hover, .ob-btn-login:hover { box-shadow: 0 14px 34px ${alpha(P, 0.5)}; transform: translateY(-1px); }
        .ob-btn-next:active, .ob-btn-login:active { transform: scale(0.985); }
        .ob-btn-next svg { animation: ob-nudge 1.6s ease-in-out infinite; }
        @keyframes ob-nudge { 0%,100% { transform: translateX(0); } 50% { transform: translateX(4px); } }

        .ob-cta { display: flex; flex-direction: column; gap: 0.65rem; }
        .ob-btn-signup {
          width: 100%; height: 52px;
          background: var(--bg-ffffff, #fff);
          color: ${P};
          border: 1.5px solid ${alpha(P, 0.35)};
          border-radius: 16px;
          font-family: 'DM Sans', sans-serif;
          font-size: 0.88rem; font-weight: 800;
          cursor: pointer; letter-spacing: 0.01em;
          display: flex; align-items: center; justify-content: center; gap: 0.5rem;
          transition: background .15s, transform .16s;
          text-decoration: none;
        }
        .dark .ob-btn-signup { color: ${lighten(P, 0.55)}; }
        .ob-btn-signup:hover  { background: ${alpha(P, 0.07)}; }
        .ob-btn-signup:active { transform: scale(0.985); }

        .ob-counter {
          text-align: center; margin-top: 0.8rem;
          font-size: 0.67rem; font-weight: 700; letter-spacing: 0.05em;
          color: var(--fg-94a3b8, #94A3B8);
        }

        /* ── Petits écrans (hauteur) ───────────────────────────────────────── */
        @media (max-height: 740px) {
          .ob-sheet { padding-top: 1.2rem; }
          .ob-title { font-size: 1.75rem; margin-bottom: 0.45rem; }
          .ob-desc  { font-size: 0.8rem; margin-bottom: 0.85rem; line-height: 1.55; }
          .ob-btn-next, .ob-btn-login { height: 48px; }
          .ob-btn-signup { height: 46px; }
          .ob-tag { margin-top: 0.35rem; margin-bottom: 0.5rem; }
          .ob-dots { margin-bottom: 0.8rem; }
        }
        @media (max-height: 620px) {
          .ob-desc { display: none; }
        }

        @media (min-width: 480px) {
          .ob-header { padding: 0.4rem 2.25rem 0; }
          .ob-sheet  { padding-left: 2.25rem; padding-right: 2.25rem; }
        }

        /* ══════════════════════════════════════════════════════════════════════
           DESKTOP (>= 900px) : texte à gauche, grande illustration à droite
           ══════════════════════════════════════════════════════════════════════ */
        @media (min-width: 900px) {
          .ob-ui {
            display: grid;
            grid-template-columns: minmax(440px, 600px) 1fr;
            grid-template-rows: auto 1fr;
          }
          .ob-header { grid-column: 1 / 3; grid-row: 1; padding: 0.6rem 3.5rem 0; }
          .ob-sheet {
            grid-column: 1; grid-row: 2;
            background: transparent; box-shadow: none; border-radius: 0;
            display: flex; flex-direction: column; justify-content: center;
            padding: 0 2rem 2rem 3.5rem;
          }
          .ob-sheet::before { display: none; }
          .ob-body { max-width: 520px; }
          .ob-tag { font-size: 0.78rem; padding: 0.38rem 1.05rem; margin-bottom: 1.1rem; }
          .ob-title { font-size: clamp(2.8rem, 3.6vw, 4.1rem); margin-bottom: 1.1rem; }
          .ob-desc { font-size: 1.02rem; max-width: 470px; margin-bottom: 2rem; }
          .ob-dots { margin-bottom: 2rem; }
          .ob-btn-next, .ob-btn-login, .ob-btn-signup, .ob-cta { max-width: 380px; height: 56px; }
          .ob-cta { height: auto; }
          .ob-counter { text-align: left; margin-top: 1.1rem; }
          .ob-art { grid-column: 2; grid-row: 2; padding: 0 3.5rem 2rem 0; }
          .ob-art-inner { width: min(100%, 720px); max-height: 640px; }
          .ob-bubble-a { width: 380px; height: 380px; right: -100px; }
        }
        @media (min-width: 1280px) {
          .ob-header { padding-left: 5rem; padding-right: 5rem; }
          .ob-sheet { padding-left: 5rem; }
        }
        @media (prefers-reduced-motion: reduce) {
          .ob-bubble, .ob-btn-next::after, .ob-btn-login::after, .ob-btn-next svg { animation: none !important; }
        }
      `}</style>

      <div
        className="ob-root"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="ob-bubble ob-bubble-a" aria-hidden="true" />
        <div className="ob-bubble ob-bubble-b" aria-hidden="true" />

        <div className="ob-ui">

          {/* ── Header : retour + logo + bouton « Passer » ── */}
          <div className="ob-header">
            <div className="ob-logo-row">
              {/* Flèche retour : visible uniquement après la 1ʳᵉ slide */}
              {slide > 0 && (
                <button
                  className="ob-back-btn"
                  onClick={goPrev}
                  aria-label="Slide précédente"
                  type="button"
                >
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
              )}
              <div className="ob-logo-wrap">
                {theme.logoUrl && (
                  <Image
                    src={theme.logoUrl}
                    alt={`Logo ${theme.name}`}
                    width={40}
                    height={40}
                    style={{ objectFit: 'cover', borderRadius: '50%' }}
                    unoptimized
                  />
                )}
              </div>
              <span className="ob-brand">{theme.name}</span>
            </div>

            {/* Le bouton « Passer » disparaît sur la dernière slide */}
            {!isLast && (
              <button className="ob-skip-btn" onClick={skipToLogin} type="button">
                Passer
              </button>
            )}
          </div>

          {/* ── Illustration humaine animée (ré-animée à chaque slide, sens selon la navigation) ── */}
          <div className="ob-art" aria-hidden="true">
            <div
              className="ob-art-inner"
              key={`ob-art-${slide}`}
              style={{ ['--ob-dx' as string]: dir } as React.CSSProperties}
            >
              <OnboardingArt scene={current.scene} colors={{ primary: P, secondary: S }} />
            </div>
          </div>

          {/* ── Texte + navigation (re-mounté à chaque slide → animation) ── */}
          <div className="ob-sheet">
            <div className="ob-body" key={`ob-body-${slide}`}>

              <div className="ob-tag">{current.tag}</div>

              <h1 className="ob-title">{current.title}</h1>

              <p className="ob-desc">{current.desc}</p>

              {/* Points de progression */}
              <div className="ob-dots" role="tablist" aria-label="Progression des slides">
                {SLIDES.map((_, i) => (
                  <div
                    key={i}
                    role="tab"
                    aria-selected={i === slide}
                    aria-label={`Slide ${i + 1}`}
                    className={`ob-dot ${i === slide ? 'ob-dot-on' : 'ob-dot-off'}`}
                    onClick={() => goTo(i)}
                  />
                ))}
              </div>

              {/* ── Boutons ── */}
              {isLast ? (

                /* Dernière slide : Se connecter + Créer un compte */
                <div className="ob-cta">
                  <Link
                    href="/login"
                    className="ob-btn-login"
                    onClick={markSeen}
                  >
                    <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M11 16l-4-4m0 0l4-4m-4 4h14m-5 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h7a3 3 0 013 3v1" />
                    </svg>
                    Se connecter
                  </Link>

                  <Link
                    href="/signup"
                    className="ob-btn-signup"
                    onClick={markSeen}
                  >
                    <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                    </svg>
                    Créer votre compte — Devenir membre
                  </Link>
                </div>

              ) : (

                /* Slides 1–5 : Bouton « Suivant » */
                <button className="ob-btn-next" onClick={goNext} type="button">
                  Suivant
                  <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                </button>

              )}

              {/* Compteur discret */}
              <div className="ob-counter" aria-live="polite">
                {slide + 1} / {SLIDES.length}
              </div>

            </div>
          </div>
        </div>
      </div>
    </>
  );
}
