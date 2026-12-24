// web/app/layout.tsx
// v2.6.0 — 🔌 AJOUT : écran « Service momentanément indisponible » sur les pages publiques
//          (components/ServiceUnavailable.tsx) quand le serveur ne répond plus, au lieu d'afficher
//          « Console Grand Chef » sur le site d'une association. Aucun autre changement.
//
// v2.5.0 — ☀️ THÈME CLAIR PAR DÉFAUT PARTOUT : `defaultTheme` passe de "system" à "light".
//          Avant, un visiteur dont l'appareil était en mode sombre voyait toute la plateforme
//          en sombre sans l'avoir choisi. Désormais tout le monde démarre en clair ; le mode
//          Sombre / Système reste disponible dans Préférences (choix enregistré par compte).
//
// v2.4.0 — 🔥 CORRIGÉ (logos) : onglet / écran d'accueil — AssoGlobal (dkmoney.store) utilise
//          son propre logo (lib/brand.ts) au lieu du logo LCD codé en dur pour tous ; chaque
//          association cliente utilise le sien (logoFile) et garde l'icône historique sans logo.
//
// v2.3.0 — 🌍 LANGUES (fr · en · pt · ff) : import de app/i18n.css et petit script inline
//          qui masque la page (au plus 2 s) quand la langue mémorisée n'est pas le français,
//          le temps que DomTranslator applique la traduction → pas d'éclair de français.
//          `<html lang>` continue de lire le cookie `i18next` (valeurs inconnues → fr).
//
// v2.2.0 — 🌙 THÈMES : import de app/theme-dark.css (palette du mode Sombre de toute
//          l'application, Lelouma Community + Grand Chef). Aucun autre changement.
//
// v2.1.0 — Restauration de Thierno Doniko comme second `author` (développeur
//          de la plateforme) dans les DEUX branches de generateMetadata —
//          Grand Chef (dkmoney.store) et chaque association cliente. Il avait
//          été retiré par erreur en v2.0.0 en supposant que le crédit
//          personnel du développeur n'avait pas sa place sur le site d'un
//          client marque-blanche ; ce n'est pas le cas : il doit apparaître
//          comme développeur sur toutes les instances, y compris celles des
//          clients (ex. leloumacommunity.com), pas seulement sur la
//          plateforme elle-même.
//
// v2.0.0 — CORRECTIF FUITE SEO MULTI-TENANT : le `metadata` statique était
//          câblé en dur sur "Lélouma Communauté pour le Développement"
//          (title, description, applicationName, authors, creator, publisher,
//          keywords, metadataBase, openGraph, twitter). Comme page.tsx (page
//          d'accueil) ne redéfinit que title/description/canonical/openGraph,
//          Next.js héritait du reste tel quel depuis ce layout — et les pages
//          sans generateMetadata propre (login, signup, etc.) héritaient de
//          TOUT. Résultat concret vérifié en prod : dkmoney.store (la
//          plateforme AssoGlobal elle-même, sans association) affichait un
//          twitter:title, des keywords et un meta-organization "Lélouma
//          Communauté pour le Développement" — et n'importe quel autre client
//          de la plateforme aurait le même problème.
//
//          `metadata` devient donc `generateMetadata()`, résolu par domaine
//          (même logique que app/page.tsx : host → getOrgData). Deux
//          branches : aucune association résolue → identité générique
//          AssoGlobal (couvre dkmoney.store et tout domaine non configuré) ;
//          association résolue → ses propres name/logo/legalName/code,
//          sans aucune référence à Lélouma en dur.
//
//          Les <meta> bruts posés à la main dans le <head> (organization,
//          organization-alternate-name, geo.region, geo.placename,
//          application-name="Grand Chef", apple-mobile-web-app-title) sont
//          retirés : ils dupliquaient/contredisaient les champs équivalents
//          de la Metadata API ci-dessous, et l'identité géographique/
//          organisationnelle par association est déjà couverte dynamiquement
//          par components/StructuredData.tsx (JSON-LD Schema.org).

import './globals.css';
import './theme-dark.css';
import './i18n.css';
import type { Metadata, Viewport } from 'next';
import { headers, cookies } from 'next/headers';
import { ThemeProvider } from '../components/theme-provider';
import { I18nProvider } from '../components/i18n-provider';
import StructuredData from '../components/StructuredData';
import ServiceUnavailable from '../components/ServiceUnavailable';
import { env } from '../lib/env';
import { ASSOGLOBAL_LOGO_FULL_URL } from '../components/AssoGlobalHome';
import { ASSOGLOBAL_BRAND } from '../lib/brand';

// Domaine officiel de la plateforme Grand Chef elle-même (hors association) —
// même valeur que PLATFORM_CANONICAL_HOST dans app/page.tsx.
const PLATFORM_HOST = 'www.dkmoney.store';

// Développeur de la plateforme — crédité comme auteur secondaire sur TOUTE
// instance (Grand Chef et chaque association cliente), quel que soit le
// domaine résolu.
const DEVELOPER_AUTHOR = { name: 'Thierno Doniko' };

// 🌍 Posé avant l'hydratation : si la langue mémorisée (localStorage, sinon cookie) est
// en / pt / ff — et la page n'est pas une zone laissée en français — on masque brièvement
// la page ; DomTranslator retire l'attribut dès que la traduction est appliquée.
const I18N_PENDING_SCRIPT = `(function(){try{var l=localStorage.getItem('i18nextLng')||((document.cookie.match(/(?:^|; )i18next=([^;]*)/)||[])[1])||'fr';l=String(l).toLowerCase().split(/[-_]/)[0];var p=location.pathname;if(['en','pt','ff'].indexOf(l)>-1&&p.indexOf('/system-admin')!==0&&p.indexOf('/mentions-legales')!==0&&p.indexOf('/confidentialite')!==0){var d=document.documentElement;d.setAttribute('data-i18n-pending','1');setTimeout(function(){d.removeAttribute('data-i18n-pending')},2000)}}catch(e){}})();`;

type OrgTheme = {
  name: string;
  legalName?: string | null;
  code?: string | null;
  logoUrl?: string | null;
  domainName?: string | null;
  city?: string | null;
  country?: string | null;
};

async function getOrgData(domain: string): Promise<OrgTheme | null> {
  try {
    const res = await fetch(`${env.apiUrl}/public/theme?domain=${encodeURIComponent(domain)}`, {
      next: { revalidate: 3600 },
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const headersList = await headers();
  const rawHost = (headersList.get('host') || '').replace(/^www\./, '');
  const org = await getOrgData(rawHost);

  const metadataBaseHost = org?.domainName || rawHost || PLATFORM_HOST;
  const metadataBase = new URL(`https://${metadataBaseHost}`);

  const sharedRobots = {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large' as const,
      'max-video-preview': -1,
      'max-snippet': -1,
    },
  };

  if (!org?.name) {
    // Aucune association résolue pour ce domaine : Grand Chef / AssoGlobal
    // lui-même (dkmoney.store), ou un domaine sans thème configuré.
    return {
      metadataBase,
      title: {
        default: 'AssoGlobal — Plateforme de gestion d’association communautaire',
        template: '%s | AssoGlobal',
      },
      description:
        'Rejoignez votre communauté, suivez les projets, réglez vos cotisations et restez informé — le tout au même endroit.',
      applicationName: 'AssoGlobal',
      authors: [{ name: 'AssoGlobal', url: metadataBase.toString() }, DEVELOPER_AUTHOR],
      creator: 'AssoGlobal',
      publisher: 'AssoGlobal',
      keywords: [
        'AssoGlobal',
        'gestion association',
        'plateforme association',
        'cotisations en ligne',
        'gestion de communauté',
      ],
      category: 'technology',
      robots: sharedRobots,
      openGraph: {
        type: 'website',
        siteName: 'AssoGlobal',
        title: 'AssoGlobal — Plateforme multi-tenant pour associations',
        description:
          'Chaque association crée sa propre plateforme numérique : membres, cotisations, projets, événements et gouvernance.',
        locale: 'fr_FR',
        images: [{ url: ASSOGLOBAL_LOGO_FULL_URL, width: 1200, height: 630, alt: 'AssoGlobal' }],
      },
      twitter: {
        card: 'summary_large_image',
        title: 'AssoGlobal — Plateforme multi-tenant pour associations',
        description:
          'Chaque association crée sa propre plateforme numérique pour ses membres, cotisations, projets et événements.',
        images: [ASSOGLOBAL_LOGO_FULL_URL],
      },
      // Identité visuelle de la plateforme (et non plus le logo LCD).
      icons: {
        icon: [{ url: ASSOGLOBAL_BRAND.favicon48, sizes: '48x48', type: 'image/png' }, { url: ASSOGLOBAL_BRAND.icon192, sizes: '192x192', type: 'image/png' }],
        apple: [{ url: ASSOGLOBAL_BRAND.apple180, sizes: '180x180', type: 'image/png' }],
        shortcut: ASSOGLOBAL_BRAND.favicon48,
      },
      appleWebApp: { capable: true, statusBarStyle: 'default', title: 'AssoGlobal' },
    };
  }

  // Association résolue : métadonnées propres à CETTE association, aucune
  // référence à Lélouma en dur — mais Thierno Doniko reste crédité comme
  // développeur, y compris sur le site du client.
  const displayTitle =
    org.legalName && org.legalName !== org.name ? `${org.name} (${org.legalName})` : org.name;
  const shortDescription = `${org.name} : rejoignez la communauté, suivez les projets, réglez vos cotisations et restez informé.`;
  const image = org.logoUrl || undefined;

  return {
    metadataBase,
    title: {
      default: `${org.name} | Espace membre`,
      template: `%s | ${org.name}`,
    },
    description: shortDescription,
    applicationName: org.name,
    authors: [{ name: org.name, url: metadataBase.toString() }, DEVELOPER_AUTHOR],
    creator: org.name,
    publisher: org.name,
    keywords: [org.name, org.legalName, org.code, org.city, org.country, 'association', 'communauté', 'cotisations en ligne'].filter(
      (v): v is string => Boolean(v)
    ),
    category: 'organization',
    robots: sharedRobots,
    openGraph: {
      type: 'website',
      siteName: org.name,
      title: displayTitle,
      description: shortDescription,
      locale: 'fr_FR',
      images: image ? [{ url: image, width: 1200, height: 630, alt: org.name }] : undefined,
    },
    twitter: {
      card: image ? 'summary_large_image' : 'summary',
      title: displayTitle,
      description: shortDescription,
      images: image ? [image] : undefined,
    },
    // Chaque association utilise SON logo (onglet, écran d'accueil) ; sans logo : icône historique.
    icons: org.logoUrl
      ? { icon: [{ url: org.logoUrl }], apple: [{ url: org.logoUrl }], shortcut: org.logoUrl }
      : { icon: [{ url: '/favicon.ico', type: 'image/x-icon' }] },
    appleWebApp: { capable: true, statusBarStyle: 'default', title: org.code || org.name },
  };
}

/**
 * ============================================================
 * VIEWPORT
 * ============================================================
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,

  themeColor: [
    {
      media: '(prefers-color-scheme: light)',
      color: '#059669',
    },
    {
      media: '(prefers-color-scheme: dark)',
      color: '#064E3B',
    },
  ],
};

/**
 * ============================================================
 * ROOT LAYOUT
 * ============================================================
 */
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  /**
   * 🌍 Récupération de la langue depuis les cookies côté serveur.
   *
   * Cela permet de conserver le comportement multilingue
   * existant de l'application.
   */
  const cookieStore = await cookies();

  const rawLang = (cookieStore.get('i18next')?.value || 'fr').toLowerCase().split(/[-_]/)[0];
  const lang = ['fr', 'en', 'pt', 'ff'].includes(rawLang) ? rawLang : 'fr';

  return (
    <html lang={lang} suppressHydrationWarning>
      <body
        suppressHydrationWarning={true}
        className="antialiased"
      >
        {/* 🌍 Masque la page (≤ 2 s) tant que la langue choisie n'est pas appliquée */}
        <script dangerouslySetInnerHTML={{ __html: I18N_PENDING_SCRIPT }} />

        {/* Données structurées Schema.org — déjà dynamiques par domaine */}
        <StructuredData />

        <I18nProvider>
          <ThemeProvider
            attribute="class"
            defaultTheme="light"
            enableSystem
            disableTransitionOnChange
          >
            {children}
            <ServiceUnavailable />
          </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  );
}