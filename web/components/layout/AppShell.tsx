//web/components/layout/AppShell.tsx
//
// 🌙 MODE SOMBRE (correctif) : fonds clairs oubliés (dégradés, rgba quasi blancs, palettes locales) convertis en variables --bg-*/--bgc-* (palette dans app/theme-dark.css). Mode clair strictement identique.
//
// v1.6 — 🔥 CORRIGÉ (bandeau « Actions requises » qui ne partait jamais) : usePendingSeenByRoute() marque une carte comme
//   consultée quand on visite sa page cible (menu, lien…). Mise en page inchangée.
//
// v1.5 — 🌍 LANGUES : useLanguageSync() aligne la langue de l'interface et celle du compte
//   (nouvel appareil → langue du compte ; choix local → compte mis à jour, emails inclus).
//
// v1.4 — 🔥 CORRIGÉ (thèmes) : useThemeSync() applique le thème enregistré sur le compte
//   (Clair / Auto / Sombre) dès l'ouverture de l'appli, y compris sur un nouvel appareil.
//
// v1.3 — 🔥 CORRIGÉ (notifications push) : usePushAutoSync() resynchronise en silence
//   l'abonnement push de l'appareil à chaque ouverture (renouvellement après expiration,
//   changement de clé VAPID). Aucune demande de permission, mise en page inchangée.
//
// v1.2 — 🆕 useTimezoneSync() : synchronise en silence le fuseau horaire de
//   l'appareil du membre avec son compte, pour que les emails (convocations
//   d'événements…) soient reçus à son heure locale. Mise en page inchangée.
//
// v1.1 — 🔒 REFACTOR (déconnexion automatique) : la logique d'inactivité était
//   copiée ici en dur (15 min, un setTimeout recréé à chaque mousemove, activité
//   non partagée entre onglets). Elle vit maintenant dans hooks/useIdleTimeout.ts
//   via <IdleLogoutGuard /> : durée configurable (NEXT_PUBLIC_IDLE_TIMEOUT_MINUTES),
//   avertissement avant déconnexion, activité partagée entre onglets. Le reste
//   du composant (mise en page) est inchangé.
//
'use client';

import React from 'react';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { MobileNav } from './MobileNav';
import { IdleLogoutGuard } from '../auth/IdleLogoutGuard';
import { useTimezoneSync } from '../../hooks/useTimezoneSync';
import { usePushAutoSync } from '../../hooks/usePushAutoSync';
import { useThemeSync } from '../../hooks/useThemeSync';
import { useLanguageSync } from '../../hooks/useLanguageSync';
import { usePendingSeenByRoute } from '../../hooks/usePendingSeenByRoute';

type AppShellProps = {
  title: string;
  children: React.ReactNode;
};

export function AppShell({
  title,
  children,
}: AppShellProps) {
  useTimezoneSync();
  usePushAutoSync();
  useThemeSync();
  useLanguageSync();
  usePendingSeenByRoute();

  return (
    <>
      <style>{`
        *, *::before, *::after {
          box-sizing: border-box;
        }

        .app-shell {
          display: flex;
          min-height: 100vh;
          background: linear-gradient(
            150deg,
            var(--bg-eef2f8, #EEF2F8) 0%,
            var(--bg-f0f4fc, #F0F4FC) 50%,
            var(--bg-e4ecf7, #E4ECF7) 100%
          );
        }

        .app-main {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          min-height: 100vh;
        }

        .page-content {
          flex: 1;
          overflow-y: auto;
          padding-bottom: 0;
        }

        @media (max-width: 768px) {
          .app-shell {
            flex-direction: column;
          }

          .page-content {
            padding-bottom: calc(
              64px + env(safe-area-inset-bottom, 0px)
            );
          }
        }

        @media (min-width: 769px) {
          .app-mobile-nav {
            display: none;
          }
        }
      `}</style>

      <div className="app-shell">
        <Sidebar />

        <div className="app-main">
          <Topbar title={title} />

          <main className="page-content">
            {children}
          </main>
        </div>
      </div>

      <MobileNav />
      <IdleLogoutGuard />
    </>
  );
}