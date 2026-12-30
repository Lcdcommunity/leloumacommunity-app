// web/content/vitrine/leloumacommunity.ts
//
// v1.0 — 🆕 NOUVEAU : contenu de la page vitrine de Lélouma Communauté pour le Développement.
//   Sources : compte rendu n° 022 du 15/11/2026 (bilan 2026, prévisions 2027, LELOU SOLIDARITY),
//   compte rendu du 26/12/2026 (inscriptions jusqu'en février 2027, élections, LCD Europe),
//   affiches « Lélouma se verdit » et « Lélouma verte ».
//   👉 Pour modifier un texte, une date, une photo ou un contact : c'est ICI, rien à changer ailleurs.
//   Les chiffres 81 écoles / 405 arbres / 11 sources sont ceux de l'affiche : présentés comme le
//   PROGRAMME (objectifs), aucun rapport ne confirmant encore leur réalisation complète.
//
import type { VitrineContent, VitrinePhoto } from './types';

const DIR = '/vitrine/lcd';
const photo = (file: string, width: number, height: number, alt: string, caption?: string): VitrinePhoto => ({
  src: `${DIR}/${file}`,
  width,
  height,
  alt,
  caption,
});

export const leloumaCommunity: VitrineContent = {
  domains: ['leloumacommunity.com'],
  name: 'Lélouma Communauté pour le Développement',
  shortName: 'LCD',
  country: 'Guinée',
  fallbackLogo: `${DIR}/logo-lcd.webp`,
  shareImage: `${DIR}/partage.jpg`,
  seoTitle: 'Lélouma Communauté pour le Développement\u00a0: un jeune, un arbre',
  seoDescription:
    'Reboisement, écoles, sources d’eau\u00a0: découvrez les actions de LCD à Lélouma et rejoignez la communauté, en Guinée comme dans la diaspora.',
  agrement: 'Agrément N° 050/MATD/RAL/PREF/LMA/CAB/2025 du 17 juillet 2025',

  dates: {
    registrationDeadline: '2027-02-28',
    electionsFrom: '2027-03-01',
    electionsUntil: '2027-03-31',
    electionsLabel: 'mars 2027',
  },

  hero: {
    titleLines: ['Un jeune,', 'un arbre.'],
    lead: 'À Lélouma, nos enfants plantent l’avenir. En Guinée comme dans la diaspora, rejoignez celles et ceux qui les accompagnent.',
    photo: photo('ecoliers-autour-du-plant.webp', 1080, 1410, 'Des écoliers et une jeune fille tiennent ensemble un jeune arbre fruitier'),
    sidePhoto: photo('mise-en-terre.webp', 1080, 1170, 'Un adolescent met un jeune oranger en terre dans la cour de l’école'),
  },

  reforestation: {
    title: 'Lélouma se verdit',
    intro:
      'Lancé le 15 août 2026, «\u00a0Un jeune, un arbre\u00a0» confie des arbres fruitiers aux élèves et protège les têtes de source. Autorités locales, écoles, jeunes et partenaires y prennent part.',
    motto: [
      { title: 'Je plante', text: 'Chaque élève met en terre son arbre fruitier, à l’école.' },
      { title: 'Je protège', text: 'Les têtes de source sont reboisées pour préserver l’eau et la biodiversité.' },
      { title: 'Je grandis avec mon arbre', text: 'Directeurs d’école et référents suivent les plants dans la durée.' },
    ],
    program: { schools: 81, treesPerSchool: 5, pupilsPerSchool: 5, teachersPerSchool: 1, springs: 11, referentsPerSpring: 1 },
    springsPhoto: photo('paysage-lelouma.webp', 1080, 1370, 'Collines boisées de Lélouma derrière une clôture de protection'),
    funding: {
      raised: 27_000_000,
      target: 22_000_000,
      currency: 'GNF',
      note: 'Collecte de la première édition, en 2026.',
    },
    gallery: [
      photo('je-plante.webp', 1080, 1718, 'Un élève en maillot vert plante une jeune pousse', 'Je plante'),
      photo('avec-les-anciens.webp', 1080, 1172, 'Deux adultes accompagnent des enfants autour d’un jeune arbre', 'Petits et grands, ensemble'),
      photo('cour-d-ecole.webp', 1080, 1152, 'Un élève installe son plant dans un trou préparé', 'Dans la cour de l’école'),
      photo('la-communaute-plante.webp', 1080, 1370, 'Une femme plante un arbre entourée de membres de la communauté', 'La communauté plante'),
      photo('derriere-le-jeune-arbre.webp', 1080, 1132, 'Un enfant accroupi derrière son jeune oranger', 'Mon arbre et moi'),
      photo('pepiniere-terrain.webp', 1080, 1410, 'Un planteur met un arbre en terre au milieu des herbes', 'Un arbre de plus'),
      photo('lancement-officiels.webp', 1080, 605, 'Les officiels assis devant la bannière Lélouma verte', 'Le lancement, avec les officiels'),
      photo('lancement-public.webp', 1080, 605, 'Habitants réunis pour le lancement du reboisement', 'La population réunie'),
    ],
    posters: [
      photo('affiche-lelouma-se-verdit.webp', 1080, 1527, 'Affiche «\u00a0Lélouma se verdit, ensemble plantons l’avenir\u00a0»', 'L’affiche de lancement'),
      photo('affiche-kakemono.webp', 900, 2135, 'Kakémono «\u00a0Lélouma verte, un jeune, un arbre\u00a0»', 'Le programme en chiffres'),
    ],
    sponsors: ['Coyah, eau de source', 'Heroes Coffee'],
    patron: 'Monsieur Ibrahima Djigue BARRY',
  },

  timeline: [
    {
      date: '2026',
      title: 'La plateforme LCD voit le jour',
      text: 'Cotisations, élections et votes, débats, projets, événements, partenaires et comptes de l’association\u00a0: tout est réuni en un seul endroit.',
    },
    {
      date: '15 août 2026',
      title: 'Lancement de «\u00a0Un jeune, un arbre\u00a0»',
      text: 'La première édition du reboisement démarre à Lélouma, avec les autorités, les écoles et les partenaires.',
      photo: photo('lancement-officiels.webp', 1080, 605, 'Les officiels au lancement du reboisement'),
    },
    {
      date: 'Septembre 2026',
      title: 'La collecte dépasse l’objectif',
      text: '27 millions de francs guinéens réunis, pour 22 millions prévus. Merci à toutes les contributrices et à tous les contributeurs.',
    },
    {
      date: '15 novembre 2026',
      title: 'Bilan de l’année et cap sur 2027',
      text: 'Les membres font le point et arrêtent le programme de l’année suivante.',
    },
    {
      date: '15 novembre 2026',
      title: 'Une entente avec LELOU SOLIDARITY',
      text: 'Ses membres rejoignent LCD à titre individuel.',
    },
    {
      date: 'Décembre 2026',
      title: 'Les inscriptions continuent',
      text: 'La période d’adhésion est prolongée jusqu’en février 2027, et la démarche d’agrément de LCD Europe est lancée.',
    },
  ],

  partnership: {
    partner: 'LELOU SOLIDARITY',
    title: 'Bienvenue aux membres de LELOU SOLIDARITY',
    text: 'Une entente a été trouvée le 15 novembre 2026\u00a0: chaque membre de LELOU SOLIDARITY peut adhérer à LCD, à titre individuel.',
    detail: 'Elle est le fruit de plus de deux ans d’échanges entre les deux communautés.',
  },

  nextYear: {
    title: 'En 2027, on voit plus grand',
    intro: 'Voici les chantiers que les membres ont inscrits au programme. Chaque adhésion les rapproche.',
    featured: {
      title: '«\u00a0Un jeune, un arbre\u00a0», deuxième édition',
      text: 'Le reboisement est reconduit, avec des compétitions entre écoles.',
      photo: photo('illustration-oranger.webp', 1080, 1435, 'Un oranger chargé de fruits (image d’illustration)'),
    },
    projects: [
      { icon: 'hangar', title: 'Un atelier professionnel', text: 'Construire un hangar pour former et travailler.' },
      { icon: 'fruit', title: 'Transformer nos fruits', text: 'Lancer des activités de transformation et d’industrie.' },
      { icon: 'ambulance', title: 'Une ambulance', text: 'La recherche est engagée pour la santé des habitants.' },
      { icon: 'ball', title: 'Sport à l’école', text: 'Tournoi de football et compétitions entre écoles.' },
      { icon: 'people', title: 'Toutes les antennes', text: 'Un représentant actif dans chaque antenne.' },
      { icon: 'map', title: 'Chaque sous-préfecture', text: 'Un plan d’activités local et un rapport trimestriel à la préfecture.' },
      { icon: 'europe', title: 'LCD Europe', text: 'Obtenir l’agrément pour agir aussi en Europe.' },
    ],
  },

  contacts: {
    // Numéros repris de l'affiche publique « Lélouma se verdit » : supprimer la ligne pour les retirer.
    whatsappNumber: '33658944985',
    whatsappLabel: 'Écrire à la présidente',
    mobileMoney: { operator: 'Orange Money', number: '00224 611 26 67 26' },
  },
};
