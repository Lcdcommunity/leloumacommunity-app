// web/content/guide/index.ts
//
// v1.0 — 🆕 NOUVEAU : contenu du guide animé « créer son compte et remplir son profil ». Une association =
//   une entrée ; les composants n'écrivent aucun nom de client en dur. Le personnage est un EXEMPLE.
//
export interface GuideContent {
  domains: string[];
  /** Adresse affichée dans la barre du navigateur du téléphone et à la fin du guide. */
  site: string;
  associationName: string;
  shortName: string;
  logo: string;
  /** Titre et boutons de l'accueil, tels que le membre les voit. */
  homeTitle: string;
  homePhoto: string;
  /** Vidéo à partager (fichier de public/) ; absente = les boutons vidéo sont masqués. */
  video?: string;
  persona: {
    firstName: string;
    lastName: string;
    antenna: string;
    antennas: string[];
    country: string;
    dial: string;
    phone: string;
    email: string;
    birthDate: string;
    placeOfBirth: string;
    countryOfBirth: string;
    originCommune: string;
    originCommunes: string[];
    city: string;
    profession: string;
    professions: string[];
  };
}

const leloumaCommunity: GuideContent = {
  domains: ['leloumacommunity.com'],
  site: 'leloumacommunity.com',
  associationName: 'Lélouma Communauté pour le Développement',
  shortName: 'LCD',
  logo: '/vitrine/lcd/logo-lcd.webp',
  homeTitle: 'Un jeune, un arbre.',
  homePhoto: '/vitrine/lcd/ecoliers-autour-du-plant.webp',
  video: '/guide/guide-compte-lcd.mp4',
  persona: {
    firstName: 'Fatoumata',
    lastName: 'DIALLO',
    antenna: 'Antenne de Lélouma',
    antennas: ['Antenne de Lélouma', 'Antenne de Conakry', 'Antenne Europe'],
    country: 'Guinée',
    dial: '+224',
    phone: '622 34 31 31',
    email: 'Fatoumata@gmail.com',
    birthDate: '30/12/1990',
    placeOfBirth: 'Lélouma',
    countryOfBirth: 'Guinée',
    originCommune: 'Lafou',
    originCommunes: ['Balaya', 'Korbè', 'Lafou', 'Linsan'],
    city: 'Lélouma',
    profession: 'Artisan / Commerçant',
    professions: ['Étudiant(e)', 'Fonctionnaire', 'Artisan / Commerçant', 'Agriculteur'],
  },
};

const GUIDES: GuideContent[] = [leloumaCommunity];

export function getGuide(host: string): GuideContent | null {
  const clean = host.toLowerCase().split(':')[0].replace(/^www\./, '');
  return GUIDES.find((g) => g.domains.includes(clean)) ?? null;
}
