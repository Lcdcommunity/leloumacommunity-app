// web/lib/brand.ts
//
// v1.0 — 🆕 NOUVEAU : identité visuelle d'AssoGlobal / Grand Chef (la plateforme elle-même),
//   distincte de celle de chaque association cliente (Lelouma Community, etc.).
//   Avant : favicon, icône d'installation (PWA) et manifest retombaient tous sur le logo LCD,
//   y compris sur dkmoney.store.
//
export const ASSOGLOBAL_BRAND = {
  name: 'AssoGlobal',
  description: "Plateforme de gestion d'association communautaire",
  themeColor: '#1448c8',
  icon192: '/assets/images/assoglobal-icon-192.png',
  icon512: '/assets/images/assoglobal-icon-512.png',
  maskable512: '/assets/images/assoglobal-maskable-512.png',
  apple180: '/assets/images/assoglobal-apple-180.png',
  favicon48: '/assets/images/assoglobal-favicon-48.png',
} as const;

/** Domaines de la plateforme elle-même (Grand Chef / AssoGlobal), par opposition aux associations. */
export function isPlatformHost(host: string | null | undefined): boolean {
  const h = (host ?? '').split(':')[0].toLowerCase().replace(/^www\./, '');
  return h === 'dkmoney.store' || h.includes('assograndchef') || h.includes('assoglobal');
}
