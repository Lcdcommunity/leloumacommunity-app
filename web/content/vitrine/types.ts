// web/content/vitrine/types.ts
//
// v1.0 — 🆕 NOUVEAU : forme du contenu d'une page vitrine publique. Une association = un fichier de
//   contenu (textes, photos, dates, contacts) ; les composants n'écrivent AUCUN nom de client en dur.
//
export interface VitrinePhoto {
  src: string;
  width: number;
  height: number;
  alt: string;
  caption?: string;
}

export type ProjectIcon = 'tree' | 'hangar' | 'fruit' | 'ambulance' | 'ball' | 'people' | 'map' | 'europe';

export interface VitrineContent {
  /** Domaines (sans « www. ») sur lesquels cette vitrine remplace la page d'accueil. */
  domains: string[];
  name: string;
  shortName: string;
  country: string;
  fallbackLogo: string;
  /** Image d'aperçu quand le lien est partagé (WhatsApp, Facebook…), 1200×630. */
  shareImage: string;
  seoTitle: string;
  seoDescription: string;
  agrement: string;

  /** Dates au format AAAA-MM-JJ : les bandeaux changent puis disparaissent d'eux-mêmes. */
  dates: {
    registrationDeadline: string;
    electionsFrom: string;
    electionsUntil: string;
    electionsLabel: string;
  };

  hero: { titleLines: string[]; lead: string; photo: VitrinePhoto; sidePhoto: VitrinePhoto };

  reforestation: {
    title: string;
    intro: string;
    motto: Array<{ title: string; text: string }>;
    program: { schools: number; treesPerSchool: number; pupilsPerSchool: number; teachersPerSchool: number; springs: number; referentsPerSpring: number };
    springsPhoto: VitrinePhoto;
    funding: { raised: number; target: number; currency: string; note: string };
    gallery: VitrinePhoto[];
    posters: VitrinePhoto[];
    sponsors: string[];
    patron: string;
  };

  timeline: Array<{ date: string; title: string; text: string; photo?: VitrinePhoto }>;

  partnership: { partner: string; title: string; text: string; detail: string };

  nextYear: {
    title: string;
    intro: string;
    featured: { title: string; text: string; photo: VitrinePhoto };
    projects: Array<{ icon: ProjectIcon; title: string; text: string }>;
  };

  contacts: {
    whatsappNumber?: string;
    whatsappLabel?: string;
    mobileMoney?: { operator: string; number: string };
  };
}
