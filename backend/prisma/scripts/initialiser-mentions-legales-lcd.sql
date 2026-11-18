-- ============================================================================
-- À LANCER AVANT LE DÉPLOIEMENT — Mentions légales : reprendre le texte ACTUEL de LCD
-- ----------------------------------------------------------------------------
-- Pourquoi : les pages /mentions-legales et /confidentialite deviennent un MODÈLE UNIQUE
-- alimenté par le profil de chaque association (clé `legal.profile` de association_settings).
-- Ce script enregistre, pour LCD uniquement, les valeurs et sections qui étaient écrites en
-- dur dans les anciennes pages : après le déploiement, le texte de LCD reste le même.
--
-- Sans danger pour l'ancien code : il ignore simplement cette ligne. Ordre conseillé :
--   1) ce script (SELECT puis INSERT)   2) déployer le backend   3) déployer le web.
-- Idempotent : relancé, il ne modifie rien (ON CONFLICT DO NOTHING). Snapshot Neon conseillé.
--
-- ⚠️ Adapte le domaine ci-dessous si le domainName de LCD n'est pas « leloumacommunity.com »
--    (le SELECT 1 te montre les associations ; Prisma Studio → associations → domainName).
-- ============================================================================

-- 1) Repérer l'association LCD (lecture seule)
SELECT id, code, name, "domainName" FROM associations ORDER BY "createdAt";

-- 2) Insertion pour l'association dont le domaine est « leloumacommunity.com »
INSERT INTO association_settings (id, "associationId", key, value, description, "createdAt", "updatedAt")
SELECT
  'legal_' || substr(md5(a.id || ':legal.profile'), 1, 20),
  a.id,
  'legal.profile',
  $json${
  "v": 1,
  "legalName": "LELOUMA COMMUNAUTE POUR LE DEVELOPPEMENT (L.C.D.)",
  "displayName": "Lélouma Communauté pour le Développement (LCD)",
  "shortName": "L.C.D.",
  "purpose": "une association à but non lucratif et apolitique œuvrant pour le développement durable",
  "headOffice": "Bâtiment de la mairie de la commune Urbaine, à Pétel, préfecture de Lélouma, République de Guinée.",
  "declaration": "DECISION N°050/MATD/RAL/PREF/LMA/CAB/2025 du 17 juillet 2025.",
  "phone": "+224 628 40 00 56",
  "email": "lelouma.community@gmail.com",
  "representativeName": "Fatoumata Binta Diallo",
  "representativeRole": "Présidente",
  "representativeLocation": "France – Paris",
  "contactService": "le Secrétariat Général de l'association",
  "communicationScope": "convocations aux Assemblées Générales, actualités de l'antenne, informations socio-politiques",
  "transparencyBasis": "Conformément à nos statuts sur la transparence communautaire",
  "sections": [
    {
      "id": "mission",
      "title": "Notre mission et notre vision",
      "kicker": "Pour aller plus loin",
      "body": "~ « Union — Travail — Progrès »\n\nL'association porte une vision de développement intégré, solidaire et durable pour l'ensemble de la préfecture de Lélouma. Son but principal est de promouvoir le développement durable de la préfecture, en fédérant l'ensemble des associations et sous-préfectures de Lélouma autour d'objectifs communs plutôt que de disperser les efforts à travers des actions isolées.\n\nL'association se fixe notamment comme objectifs de :\n\n- Contribuer à l'amélioration des services de santé, de l'éducation et de la formation professionnelle dans toutes les sous-préfectures ;\n- Participer activement au développement de l'agriculture, de l'élevage et des activités génératrices de revenus ;\n- Sensibiliser à l'urgence climatique à travers la lutte contre les feux de brousse, le braconnage, la déforestation, et promouvoir le reboisement et les énergies propres ;\n- Identifier, concevoir et mettre en œuvre des projets structurants pour la communauté, et rechercher des financements auprès d'associations, ONG, fondations ou institutions ;\n- Porter une attention particulière aux couches sociales les plus vulnérables ;\n- Valoriser la culture, le sport et le tourisme éco-responsable."
    },
    {
      "id": "gouvernance",
      "title": "Gouvernance",
      "body": "L'association s'organise autour de cinq instances : l'Assemblée Générale, le Comité Directeur (organe exécutif élu pour 3 ans), le Conseil des sages (rôle de médiation et de discipline), les antennes locales et internationales, et quatre Commissions Techniques qui pilotent les projets par domaine :\n\n+ Commission 1 | Éducation, Santé, Citoyenneté et Protection de l'enfance\n+ Commission 2 | Information, Communication, Sport, Culture et Sécurité\n+ Commission 3 | Agriculture, Sécurité alimentaire, Environnement, Tourisme et Biodiversité\n+ Commission 4 | Solidarité, Infrastructures, PME, Artisanat et Formation professionnelle\n\nToutes les fonctions exercées au sein de l'association sont bénévoles ; seuls les frais engagés dans l'accomplissement d'un mandat peuvent être remboursés sur justificatifs."
    },
    {
      "id": "ressources",
      "title": "Ressources financières",
      "body": "Conformément à ses statuts, L.C.D. finance ses actions par :\n\n- Les cotisations de ses membres, dont le montant est fixé par le Comité Directeur et approuvé par l'Assemblée Générale ;\n- L'organisation de manifestations de soutien (événements culturels, activités sportives, spectacles, brocantes) ;\n- Le mécénat, les dons et les legs ;\n- Les subventions d'États et d'organisations internationales."
    },
    {
      "id": "antenne-france",
      "title": "L'antenne LCD France",
      "body": "Afin de mieux structurer l'engagement de la diaspora, une antenne dédiée — **« Lélouma Communauté pour le Développement – France » (LCD France)** — a été constituée en France sous le régime de la loi du 1er juillet 1901, lors de l'Assemblée Générale constitutive tenue sur WhatsApp, le 19 août 2026. Il s'agit d'une association distincte, actuellement en cours de formalités de déclaration auprès de la préfecture des Yvelines.\n\n> **Siège social :** Mairie de Lélouma, Guinée.\n> **Conseil d'administration :** Présidente — Fatoumata Binta DIALLO · Trésorier — Elhadj Cellou DIALLO · Secrétaire général — Alpha DIALLO"
    }
  ]
}$json$::jsonb,
  'Mentions légales & confidentialité : variables de l''association et sections libres.',
  now(),
  now()
FROM associations a
WHERE a."domainName" = 'leloumacommunity.com'
ON CONFLICT ("associationId", key) DO NOTHING;

-- 3) Contrôle : doit renvoyer 1 ligne
SELECT s."associationId", a.name, s.key, s."updatedAt"
FROM association_settings s JOIN associations a ON a.id = s."associationId"
WHERE s.key = 'legal.profile';
