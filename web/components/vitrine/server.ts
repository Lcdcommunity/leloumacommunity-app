// web/components/vitrine/server.ts
//
// v1.0 — 🆕 NOUVEAU : préparation côté serveur de la vitrine (métadonnées de partage, logo et couleurs).
//   Partagé par « / » et « /decouvrir ». Si l'API dort ou est injoignable, la vitrine s'affiche quand même.
//
import type { Metadata } from 'next';
import type { VitrineContent } from '../../content/vitrine';
import { env } from '../../lib/env';

export function vitrineMetadata(vitrine: VitrineContent): Metadata {
  const image = { url: vitrine.shareImage, width: 1200, height: 630, alt: vitrine.name };
  return {
    title: { absolute: vitrine.seoTitle },
    description: vitrine.seoDescription,
    alternates: { canonical: `https://${vitrine.domains[0]}/` },
    openGraph: { type: 'website', locale: 'fr_FR', siteName: vitrine.name, title: vitrine.seoTitle, description: vitrine.seoDescription, images: [image] },
    twitter: { card: 'summary_large_image', title: vitrine.seoTitle, description: vitrine.seoDescription, images: [vitrine.shareImage] },
  };
}

async function getJson<T>(path: string, revalidate: number): Promise<T | null> {
  try {
    const res = await fetch(`${env.apiUrl}${path}`, { next: { revalidate }, signal: AbortSignal.timeout(2500) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Logo, couleurs et présence de projets publiés : tout est facultatif. */
export async function loadVitrineTheme(domain: string) {
  const q = `domain=${encodeURIComponent(domain)}`;
  const [theme, projects] = await Promise.all([
    getJson<{ logoUrl?: string | null; themeColors?: { primary?: string; secondary?: string } | null }>(`/public/theme?${q}`, 3600),
    getJson<{ items?: unknown[] }>(`/public/projects?${q}`, 300),
  ]);
  return {
    logoUrl: theme?.logoUrl,
    primary: theme?.themeColors?.primary,
    secondary: theme?.themeColors?.secondary,
    hasProjects: (projects?.items?.length ?? 0) > 0,
  };
}
