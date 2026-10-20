//web/next.config.ts
//
// v1.2 — 🔥 CORRIGÉ : « Consulter les sociétés de transfert » (console Grand Chef) ouvre
//   dkmoney.store/transfert/sso#a=<jeton> mais RIEN ne servait /transfert : l'application
//   LCD répondait par son 404 Next.js. Le portail Direct Transf'air (apps/web-admin, Vite,
//   construit avec VITE_BASE_PATH=/transfert) est un autre déploiement Vercel : on le monte
//   derrière la console par une réécriture /transfert/* → TRANSFERT_WEB_URL/* (le préfixe est
//   retiré : le déploiement Direct Transf'air sert ses fichiers à la racine). Adresse du portail
//   = variable d'environnement TRANSFERT_WEB_URL (ex. https://mon-portail.vercel.app), rien en
//   dur : variable absente ⇒ aucune réécriture, comportement strictement inchangé.
//
// v1.1 — 🔥 AJOUT (sécurité) : en-têtes de sécurité sur toutes les pages
//   (aucun n'était défini) : nosniff, anti-clickjacking (X-Frame-Options
//   SAMEORIGIN — aucune <iframe> dans l'application), Referrer-Policy, HSTS et
//   Permissions-Policy (caméra/micro/géolocalisation coupés : aucun écran ne les
//   utilise, vérifié). Pas de Content-Security-Policy ici : l'application repose
//   sur des styles/scripts en ligne, une CSP stricte la casserait ; à étudier
//   séparément avec un jeu de nonces. Rewrites et images : inchangés.
//
import type { NextConfig } from 'next';

const BACKEND_URL = (process.env.BACKEND_URL ?? 'https://lcd-community.onrender.com').replace(/\/+$/, '');

// Portail Direct Transf'air (déploiement Vercel séparé), monté sous /transfert. Facultatif.
// Doit être une adresse complète (https://…) : une valeur mal formée est IGNORÉE (avertissement
// au build) au lieu de faire échouer le déploiement de toute la console.
const TRANSFERT_WEB_URL = (() => {
  const raw = (process.env.TRANSFERT_WEB_URL ?? '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  if (!/^https?:\/\/[^\s/]+$/i.test(raw)) {
    console.warn(
      `[next.config] TRANSFERT_WEB_URL ignorée : « ${raw} » n'est pas une adresse de la forme https://mon-portail.vercel.app (sans chemin).`,
    );
    return '';
  }
  return raw;
})();

const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: '/:path*',
        headers: SECURITY_HEADERS,
      },
    ];
  },

  async rewrites() {
    return [
      {
        source: '/static/:path*',
        destination: `${BACKEND_URL}/static/:path*`,
      },
      ...(TRANSFERT_WEB_URL
        ? [
            { source: '/transfert', destination: `${TRANSFERT_WEB_URL}/` },
            { source: '/transfert/:path*', destination: `${TRANSFERT_WEB_URL}/:path*` },
          ]
        : []),
    ];
  },

  images: {
    remotePatterns: [
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '3001',
        pathname: '/static/**',
      },
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
};

export default nextConfig;
