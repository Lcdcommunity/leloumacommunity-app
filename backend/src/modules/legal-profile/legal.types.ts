// backend/src/modules/legal-profile/legal.types.ts
//
// v1.0 — 🆕 NOUVEAU : types du module « Mentions légales & confidentialité » (module isolé).
//   Un MODÈLE UNIQUE (géré par la plateforme) + le PROFIL de chaque association (variables) + des
//   SECTIONS LIBRES optionnelles propres à l'association. Le document final est construit côté serveur
//   (legal-template.ts) et rendu tel quel par le web : aucun HTML n'est jamais échangé.
//
export type LegalDocKind = 'mentions' | 'privacy';

/** Variables propres à une association (toutes facultatives : un champ vide est simplement masqué). */
export interface LegalProfileFields {
  /** Dénomination officielle complète (ex. « … POUR LE DEVELOPPEMENT (L.C.D.) »). Repli : Association.legalName puis name. */
  legalName?: string;
  /** Dénomination d'usage dans les textes (propriété intellectuelle). Repli : Association.name. */
  displayName?: string;
  /** Sigle / nom court (ex. « L.C.D. »). Repli : Association.name. */
  shortName?: string;
  /** Nature / objet en une phrase (ex. « une association à but non lucratif … »). */
  purpose?: string;
  /** Siège social en texte libre. Repli : adresse de l'association. */
  headOffice?: string;
  /** Déclaration officielle / récépissé / n° d'enregistrement. Repli : Association.registrationNumber. */
  declaration?: string;
  /** Repli : Association.phone. */
  phone?: string;
  /** Repli : Association.email. */
  email?: string;
  representativeName?: string;
  /** Ex. « Présidente », « Président ». Défaut : « Représentant légal ». */
  representativeRole?: string;
  /** Ex. « France – Paris ». */
  representativeLocation?: string;
  /** Qui traite les demandes de droits RGPD (défaut : « le bureau de l'association »). */
  contactService?: string;
  /** Exemples de communications officielles (politique de confidentialité, § 3). */
  communicationScope?: string;
  /** Fondement de la transparence des cotisations (politique de confidentialité, § 4). */
  transparencyBasis?: string;
}

/** Section libre, propre à l'association (mission, gouvernance, commissions, ressources…). */
export interface LegalSectionInput {
  id: string;
  title: string;
  /** Texte au mini-balisage (voir legal-markup.ts). */
  body: string;
  /** Si renseigné : un séparateur + ce libellé précèdent la section (ex. « Pour aller plus loin »). */
  kicker?: string;
}

/** Valeur stockée dans AssociationSetting (clé `legal.profile`). */
export interface StoredLegalProfile extends LegalProfileFields {
  v: 1;
  sections: LegalSectionInput[];
}

export type LegalBlock =
  | { kind: 'p'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'cards'; cards: Array<{ title: string; text: string }> }
  | { kind: 'highlight'; paragraphs: string[] }
  | { kind: 'motto'; text: string };

export interface LegalSectionDoc {
  id: string;
  number: number;
  title: string;
  kicker?: string;
  blocks: LegalBlock[];
  /** true = section du modèle commun (non modifiable par l'association) ; false = section libre. */
  fromTemplate: boolean;
}

export interface LegalDocument {
  kind: LegalDocKind;
  title: string;
  description?: string;
  badge?: string;
  sections: LegalSectionDoc[];
  templateVersion: string;
}

/** Données d'association utilisées par le modèle (lues en base, jamais saisies côté client). */
export interface LegalAssociationFacts {
  name: string;
  legalName?: string | null;
  registrationNumber?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  postalCode?: string | null;
  city?: string | null;
  country?: string | null;
  phone?: string | null;
  email?: string | null;
  logoUrl?: string | null;
}
