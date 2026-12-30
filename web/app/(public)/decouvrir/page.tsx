// web/app/(public)/decouvrir/page.tsx
//
// v1.0 — 🆕 NOUVEAU : adresse directe de la vitrine (/decouvrir), consultable aussi par un membre déjà
//   connecté (la page d'accueil « / » le renvoie vers son tableau de bord). 404 sur les autres domaines.
//
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import Vitrine from '../../../components/vitrine/Vitrine';
import { getVitrine } from '../../../content/vitrine';
import { loadVitrineTheme, vitrineMetadata } from '../../../components/vitrine/server';

async function resolve() {
  return { vitrine: getVitrine((await headers()).get('host') || '') };
}

export async function generateMetadata(): Promise<Metadata> {
  const { vitrine } = await resolve();
  return vitrine ? vitrineMetadata(vitrine) : {};
}

export default async function Page() {
  const { vitrine } = await resolve();
  if (!vitrine) notFound();
  return <Vitrine content={vitrine} {...await loadVitrineTheme(vitrine.domains[0])} />;
}
