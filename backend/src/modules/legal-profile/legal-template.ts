// backend/src/modules/legal-profile/legal-template.ts
//
// v1.0 — 🆕 NOUVEAU : MODÈLE UNIQUE des deux pages légales publiques (mentions légales, politique de
//   confidentialité). Fonction PURE : (données d'association + profil) → document structuré.
//   • Sections 1-4 (mentions) et 1-6 (confidentialité) = BLOC PLATEFORME + variables de l'association.
//   • Les SECTIONS LIBRES de l'association (mission, gouvernance, commissions…) sont ajoutées à la suite
//     des mentions légales et numérotées automatiquement.
//   • Un champ non renseigné est MASQUÉ (jamais remplacé par le texte d'une autre association).
//   • Pour LCD, le script prisma/scripts/initialiser-mentions-legales-lcd.sql stocke exactement ses
//     valeurs actuelles : le rendu reste le même qu'avant.
//
import type {
  LegalAssociationFacts, LegalBlock, LegalDocument, LegalProfileFields, LegalSectionDoc, LegalSectionInput,
} from './legal.types';
import { parseLegalMarkup } from './legal-markup';
import { DEVELOPER_CREDIT, HOSTING_PROVIDERS, LEGAL_TEMPLATE_VERSION } from './legal-platform.constants';
import { resolveLegalValues } from './legal-profile-policy';

const p = (text: string): LegalBlock => ({ kind: 'p', text });

function section(id: string, number: number, title: string, blocks: LegalBlock[]): LegalSectionDoc {
  return { id, number, title, blocks, fromTemplate: true };
}

/** Évite qu'une saisie casse le mini-balisage inline (** et crochets) dans les valeurs injectées. */
function safe(value: string): string {
  return value.replace(/\*\*/g, '').replace(/[\[\]]/g, '');
}

/** « l'association X » — sans doublon quand le nom commence déjà par « Association » (ex. « Association Solidaire »). */
function assocRef(name: string): string {
  return /^association\b/i.test(name) ? `l'${name}` : `l'association ${name}`;
}

/** « de X » avec élision correcte (de Lélouma… / d'Entraide… / de l'Association …). */
function deName(name: string): string {
  if (/^association\b/i.test(name)) return `de l'${name}`;
  if (/^[aeiouyàâäéèêëîïôöùûüh]/i.test(name)) return `d'${name}`;
  return `de ${name}`;
}

export function buildMentionsDocument(
  assoc: LegalAssociationFacts,
  profile: LegalProfileFields,
  sections: LegalSectionInput[],
): LegalDocument {
  const v = resolveLegalValues(assoc, profile);
  const providers = HOSTING_PROVIDERS.map((h) => h.name.split(' ')[0].replace(/[^A-Za-zÀ-ÿ]/g, '')).join(', ');

  // 1. Éditeur
  const editor: LegalBlock[] = [
    p(
      `La présente plateforme web est éditée et gérée par ${
        /^association\b/i.test(v.legalName) ? `**${safe(v.legalName)}**` : `l'association **${safe(v.legalName)}**`
      }` +
        (v.purpose ? `, ${safe(v.purpose)}.` : '.'),
    ),
  ];
  const rows: string[] = [];
  if (v.headOffice) rows.push(`**Siège social :** ${safe(v.headOffice)}`);
  if (v.declaration) rows.push(`**Déclaration officielle :** ${safe(v.declaration)}`);
  if (v.phone) rows.push(`**Téléphone :** ${safe(v.phone)}`);
  if (v.email) rows.push(`**Contact :** ${safe(v.email)}`);
  if (v.representativeName) {
    rows.push(
      `**${safe(v.representativeRole)} :** ${safe(v.representativeName)}` +
        (v.representativeLocation ? ` (${safe(v.representativeLocation)})` : ''),
    );
  }
  rows.push(
    `**Développeur / Webmaster :** [${DEVELOPER_CREDIT.name}](${DEVELOPER_CREDIT.path}) (${DEVELOPER_CREDIT.location})`,
  );
  editor.push({ kind: 'list', items: rows });

  // 2. Hébergement (plateforme)
  const hosting: LegalBlock[] = [
    p('Le site et ses services reposent sur les prestataires techniques suivants :'),
    { kind: 'list', items: HOSTING_PROVIDERS.map((h) => `**${h.role} :** ${h.name} — ${h.address}.`) },
  ];

  // 3. Propriété intellectuelle
  const ip: LegalBlock[] = [
    p(
      `Le logo, la dénomination « ${safe(v.displayName)} » ainsi que l'ensemble des contenus (textes, images, interfaces) présents sur cette plateforme sont la propriété exclusive de l'association. Toute utilisation, reproduction ou manipulation frauduleuse à des fins personnelles ou commerciales sans l'autorisation expresse du bureau exécutif est strictement interdite et s'expose à des poursuites.`,
    ),
  ];

  // 4. Responsabilité
  const liability: LegalBlock[] = [
    p(
      `${assocRef(safe(v.shortName)).replace(/^l'/, "L'")} met tout en œuvre pour assurer l'exactitude des informations financières et associatives diffusées sur la plateforme (transparence des cotisations, projets, etc.). Toutefois, elle ne saurait être tenue responsable des éventuelles omissions ou erreurs de saisie, ni d'une interruption ou indisponibilité du service liée à ses prestataires techniques (${providers}). En cas de litige, un traitement à l'amiable sera privilégié avant tout recours aux juridictions compétentes.`,
    ),
  ];

  const docSections: LegalSectionDoc[] = [
    section('editeur', 1, 'Éditeur de la plateforme', editor),
    section('hebergement', 2, 'Hébergement', hosting),
    section('propriete', 3, 'Propriété intellectuelle', ip),
    section('responsabilite', 4, 'Responsabilité', liability),
  ];

  // 5+. Sections libres de l'association
  let n = docSections.length;
  for (const s of sections) {
    n += 1;
    docSections.push({
      id: s.id,
      number: n,
      title: s.title,
      kicker: s.kicker,
      blocks: parseLegalMarkup(s.body),
      fromTemplate: false,
    });
  }

  return {
    kind: 'mentions',
    title: 'Mentions Légales',
    description: `Cadre officiel de la plateforme numérique ${deName(v.displayName)}.`,
    sections: docSections,
    templateVersion: LEGAL_TEMPLATE_VERSION,
  };
}

export function buildPrivacyDocument(assoc: LegalAssociationFacts, profile: LegalProfileFields): LegalDocument {
  const v = resolveLegalValues(assoc, profile);
  const short = safe(v.shortName);

  const sections: LegalSectionDoc[] = [
    section('preambule', 1, 'Préambule et consentement', [
      p(
        `La présente politique de confidentialité décrit la manière dont **${safe(v.legalName)}** collecte, utilise et protège les données personnelles de ses membres. La création d'un compte sur notre plateforme numérique implique l'acceptation sans réserve de cette politique, conformément à nos principes de transparence communautaire.`,
      ),
    ]),
    section('donnees', 2, 'Données collectées', [
      p(
        "Pour assurer le bon fonctionnement de l'association et la gestion des membres, nous collectons les informations suivantes lors de votre inscription et de votre utilisation de la plateforme :",
      ),
      {
        kind: 'list',
        items: [
          "**Informations d'identité :** Nom, prénom, adresse email, numéro de téléphone.",
          '**Informations associatives :** Antenne de rattachement, statut professionnel ou fonction.',
          "**Données financières :** Historique des cotisations, dons, statuts des paiements et méthodes utilisées (les coordonnées bancaires ou de Mobile Money directes ne sont pas conservées sur nos serveurs).",
        ],
      },
    ]),
    section('utilisation', 3, 'Utilisation des données', [
      p(`Vos données sont strictement utilisées dans le cadre exclusif du fonctionnement de ${assocRef(short)} :`),
      {
        kind: 'list',
        items: [
          'Validation de la qualité de membre adhérent et édition de la carte de membre dématérialisée.',
          'Suivi transparent des cotisations, gestion des retards et financement des projets.',
          `Communication officielle (${safe(v.communicationScope)}).`,
        ],
      },
    ]),
    section('transparence', 4, 'Transparence et partage des données', [
      p(
        `${safe(v.transparencyBasis)}, certaines données (comme le statut des cotisations ou l'état de retardataire) peuvent être visibles par les autres membres actifs au sein de la plateforme.`,
      ),
      p(
        `**En aucun cas**, ${assocRef(short)} ne vendra, ne louera ou ne cédera vos données personnelles à des tiers ou à des fins commerciales.`,
      ),
    ]),
    section('securite', 5, 'Sécurité et conservation', [
      p(
        "Nous mettons en œuvre des mesures de sécurité techniques (chiffrement des mots de passe, connexions sécurisées) pour protéger vos informations. Vos données sont conservées pendant toute la durée de votre adhésion. En cas de perte de la qualité de membre (démission, radiation, exclusion), vos données seront archivées conformément aux obligations légales de conservation des registres de l'association, puis supprimées.",
      ),
    ]),
    section('droits', 6, 'Vos droits', [
      p(
        `Vous disposez d'un droit d'accès, de rectification et de suppression de vos données personnelles. Vous pouvez exercer ce droit directement depuis les paramètres de votre profil sur la plateforme, ou en contactant ${safe(v.contactService)} à l'adresse fournie dans les mentions légales.`,
      ),
    ]),
  ];

  return {
    kind: 'privacy',
    title: 'Politique de Confidentialité',
    badge: "Acceptation obligatoire pour l'adhésion",
    sections,
    templateVersion: LEGAL_TEMPLATE_VERSION,
  };
}
