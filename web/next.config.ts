//web/next.config.ts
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
