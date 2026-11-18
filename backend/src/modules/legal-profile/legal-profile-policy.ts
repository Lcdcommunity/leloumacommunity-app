// backend/src/modules/legal-profile/legal-profile-policy.ts
//
// v1.0 — 🆕 NOUVEAU : règles PURES et testables du profil légal d'une association
//   (validation / nettoyage des saisies, valeurs de repli, lecture tolérante de la valeur stockée).
//   Aucune dépendance NestJS / Prisma.
//
import type { LegalAssociationFacts, LegalProfileFields, LegalSectionInput, StoredLegalProfile } from './legal.types';
import { MAX_BODY_CHARS } from './legal-markup';

export const LEGAL_SETTING_KEY = 'legal.profile';
export const MAX_SECTIONS = 12;

/** Champ → longueur maximale. Les clés absentes de cette table sont ignorées (liste blanche). */
export const FIELD_LIMITS: Record<keyof LegalProfileFields, number> = {
  legalName: 200,
  displayName: 200,
  shortName: 60,
  purpose: 300,
  headOffice: 300,
  declaration: 300,
  phone: 40,
  email: 160,
  representativeName: 120,
  representativeRole: 80,
  representativeLocation: 120,
  contactService: 120,
  communicationScope: 300,
  transparencyBasis: 200,
};

const FIELD_KEYS = Object.keys(FIELD_LIMITS) as Array<keyof LegalProfileFields>;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clean(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const v = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return v ? v.slice(0, max) : undefined;
}

export interface ParsedProfile {
  value: StoredLegalProfile;
  errors: string[];
}

/** Valide et nettoie un corps de requête. Ne jette pas : renvoie la liste des erreurs (400 côté service). */
export function parseProfileInput(input: unknown): ParsedProfile {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const errors: string[] = [];
  const out: StoredLegalProfile = { v: 1, sections: [] };

  for (const key of FIELD_KEYS) {
    const raw = src[key];
    if (raw !== undefined && raw !== null && typeof raw !== 'string') {
      errors.push(`Le champ « ${key} » doit être un texte.`);
      continue;
    }
    if (typeof raw === 'string' && raw.trim().length > FIELD_LIMITS[key]) {
      errors.push(`Le champ « ${key} » dépasse ${FIELD_LIMITS[key]} caractères.`);
      continue;
    }
    const v = clean(raw, FIELD_LIMITS[key]);
    if (v !== undefined) (out as unknown as Record<string, string>)[key] = v;
  }
  if (out.email && !EMAIL_RE.test(out.email)) errors.push("L'adresse e-mail de contact est invalide.");

  const rawSections = src.sections;
  if (rawSections !== undefined && rawSections !== null) {
    if (!Array.isArray(rawSections)) {
      errors.push('Les sections doivent être une liste.');
    } else if (rawSections.length > MAX_SECTIONS) {
      errors.push(`Maximum ${MAX_SECTIONS} sections libres.`);
    } else {
      const seen = new Set<string>();
      rawSections.forEach((s, i) => {
        const o = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
        const title = clean(o.title, 120);
        const body = typeof o.body === 'string' ? o.body.replace(/\r\n?/g, '\n').trim() : '';
        if (!title && !body) return; // section vide : ignorée
        if (!title) {
          errors.push(`La section ${i + 1} n'a pas de titre.`);
          return;
        }
        if (body.length > MAX_BODY_CHARS) {
          errors.push(`La section « ${title} » dépasse ${MAX_BODY_CHARS} caractères.`);
          return;
        }
        let id = clean(o.id, 40)?.replace(/[^a-zA-Z0-9_-]/g, '') || `s${i + 1}`;
        while (seen.has(id)) id = `${id}x`;
        seen.add(id);
        const kicker = clean(o.kicker, 80);
        const section: LegalSectionInput = { id, title, body };
        if (kicker) section.kicker = kicker;
        out.sections.push(section);
      });
    }
  }
  return { value: out, errors };
}

/** Lecture tolérante de la valeur JSON stockée (jamais d'exception : valeur illisible = profil vide). */
export function readStoredProfile(raw: unknown): StoredLegalProfile {
  const parsed = parseProfileInput(raw);
  return parsed.value;
}

/** Données d'association saisies dans le formulaire de déploiement (association pas encore créée) — aperçu uniquement. */
export function parseFactsInput(input: unknown): LegalAssociationFacts | null {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const name = clean(src.name, 200);
  if (!name) return null;
  return {
    name,
    registrationNumber: clean(src.registrationNumber, 120) ?? null,
    addressLine1: clean(src.addressLine1, 200) ?? null,
    postalCode: clean(src.postalCode, 20) ?? null,
    city: clean(src.city, 100) ?? null,
    country: clean(src.country, 100) ?? null,
    phone: clean(src.phone, 40) ?? null,
    email: clean(src.email, 160) ?? null,
  };
}

export interface ResolvedLegalValues {
  legalName: string;
  displayName: string;
  shortName: string;
  purpose?: string;
  headOffice?: string;
  declaration?: string;
  phone?: string;
  email?: string;
  representativeName?: string;
  representativeRole: string;
  representativeLocation?: string;
  contactService: string;
  communicationScope: string;
  transparencyBasis: string;
}

export const DEFAULT_CONTACT_SERVICE = "le bureau de l'association";
export const DEFAULT_COMMUNICATION_SCOPE = "convocations aux assemblées, actualités de l'association";
export const DEFAULT_TRANSPARENCY_BASIS = "Conformément aux règles de transparence de l'association";
export const DEFAULT_REPRESENTATIVE_ROLE = 'Représentant légal';

function composeAddress(a: LegalAssociationFacts): string | undefined {
  const cityLine = [a.postalCode, a.city].filter((x) => x && String(x).trim()).join(' ');
  const parts = [a.addressLine1, a.addressLine2, cityLine, a.country]
    .map((x) => (x ?? '').toString().trim())
    .filter(Boolean);
  return parts.length ? parts.join(', ') : undefined;
}

/** Fusionne profil + données d'association : la saisie légale prime, sinon repli sur les colonnes existantes. */
export function resolveLegalValues(assoc: LegalAssociationFacts, profile: LegalProfileFields): ResolvedLegalValues {
  const nz = (v?: string | null) => (v && v.trim() ? v.trim() : undefined);
  return {
    legalName: nz(profile.legalName) ?? nz(assoc.legalName) ?? assoc.name,
    displayName: nz(profile.displayName) ?? assoc.name,
    shortName: nz(profile.shortName) ?? assoc.name,
    purpose: nz(profile.purpose),
    headOffice: nz(profile.headOffice) ?? composeAddress(assoc),
    declaration: nz(profile.declaration) ?? nz(assoc.registrationNumber),
    phone: nz(profile.phone) ?? nz(assoc.phone),
    email: nz(profile.email) ?? nz(assoc.email),
    representativeName: nz(profile.representativeName),
    representativeRole: nz(profile.representativeRole) ?? DEFAULT_REPRESENTATIVE_ROLE,
    representativeLocation: nz(profile.representativeLocation),
    contactService: nz(profile.contactService) ?? DEFAULT_CONTACT_SERVICE,
    communicationScope: nz(profile.communicationScope) ?? DEFAULT_COMMUNICATION_SCOPE,
    transparencyBasis: nz(profile.transparencyBasis) ?? DEFAULT_TRANSPARENCY_BASIS,
  };
}
