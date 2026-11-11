// web/app/manifest.ts
//
// v1.1 — 🔥 CORRIGÉ (logo AssoGlobal) :
//   • Le fichier s'appelait « manifest.ts  ts » (nom erroné) : Next.js ne le reconnaissait pas,
//     donc aucun manifest n'était servi. Il porte maintenant le bon nom.
//   • Sur dkmoney.store (AssoGlobal / Grand Chef), le repli retombait sur « Lelouma Community »
//     et son logo. La plateforme a maintenant sa propre identité (lib/brand.ts) ; une
//     association garde son nom et son logo ; un domaine inconnu retombe sur AssoGlobal.
//   • Icône « maskable » dédiée (marge de sécurité Android) pour AssoGlobal.
//
import type { MetadataRoute } from 'next';
import { headers } from 'next/headers';
import { api } from '../lib/api-client';
import { ASSOGLOBAL_BRAND, isPlatformHost } from '../lib/brand';

function guessMimeType(url: string): string {
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

function platformManifest(): MetadataRoute.Manifest {
  return {
    name: ASSOGLOBAL_BRAND.name,
    short_name: ASSOGLOBAL_BRAND.name,
    description: ASSOGLOBAL_BRAND.description,
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: ASSOGLOBAL_BRAND.themeColor,
    icons: [
      { src: ASSOGLOBAL_BRAND.icon192, sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: ASSOGLOBAL_BRAND.icon512, sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: ASSOGLOBAL_BRAND.maskable512, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const headersList = await headers();
  const hostname = (headersList.get('host') || '').split(':')[0];

  // Domaine de la plateforme : identité AssoGlobal, sans appel API.
  if (isPlatformHost(hostname)) return platformManifest();

  // Valeurs de repli neutres — utilisées en local et sur les previews Vercel.
  let name = 'Lelouma Community';
  let themeColor = '#059669';
  let iconUrl = '/assets/images/logolcd.jpg';

  const isGenericHost = !hostname || hostname === 'localhost' || hostname.endsWith('.vercel.app');

  if (!isGenericHost) {
    try {
      const theme = await api.getPublicTheme(hostname);
      if (theme?.name) {
        name = theme.name;
        themeColor = theme.themeColors?.primary || themeColor;
        iconUrl = theme.logoUrl || iconUrl;
      } else {
        // Domaine inconnu d'aucune association : ce n'est pas Lelouma, on affiche AssoGlobal.
        return platformManifest();
      }
    } catch {
      // Erreur réseau : repli silencieux, jamais de blocage du manifest.
    }
  }

  const shortName = name.length > 12 ? name.slice(0, 12) : name;
  const iconType = guessMimeType(iconUrl);

  return {
    name,
    short_name: shortName,
    description: "Plateforme de gestion d'association communautaire",
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: themeColor,
    icons: [
      { src: iconUrl, sizes: '192x192', type: iconType, purpose: 'any' },
      { src: iconUrl, sizes: '192x192', type: iconType, purpose: 'maskable' },
    ],
  };
}
