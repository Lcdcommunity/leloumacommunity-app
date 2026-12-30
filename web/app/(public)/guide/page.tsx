// web/app/(public)/guide/page.tsx
//
// v1.0 — 🆕 NOUVEAU : guide animé « créer son compte et remplir son profil » (/guide), ouvert à tous.
//   404 sur les domaines qui n'ont pas de contenu de guide.
//
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import localFont from 'next/font/local';
import GuidePlayer from '../../../components/guide/GuidePlayer';
import { getGuide } from '../../../content/guide';

const display = localFont({ src: '../../../components/vitrine/fonts/bricolage.woff2', weight: '200 800', variable: '--vt-display', display: 'swap' });

async function resolve() {
  return getGuide((await headers()).get('host') || '');
}

export async function generateMetadata(): Promise<Metadata> {
  const guide = await resolve();
  if (!guide) return {};
  const title = `Créer son compte ${guide.shortName}, pas à pas`;
  const description = 'Un guide animé sur téléphone : créer son compte de membre, puis remplir son profil.';
  return { title, description, openGraph: { title, description } };
}

export default async function Page() {
  const guide = await resolve();
  if (!guide) notFound();
  return <GuidePlayer content={guide} fontClass={display.variable} />;
}
