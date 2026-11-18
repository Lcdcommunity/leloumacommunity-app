// web/lib/legal-api.ts
//
// v1.0 — 🆕 NOUVEAU : client du module backend `legal-profile` (mentions légales & confidentialité).
//   Routes (toutes existantes côté API) : GET /public/legal · GET|PUT /legal-profile/current ·
//   POST /legal-profile/preview · GET|PUT /system-admin/legal/associations/:id ·
//   POST /system-admin/legal/preview.
//
import { http } from './http';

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
  fromTemplate: boolean;
}

export interface LegalDocument {
  kind: 'mentions' | 'privacy';
  title: string;
  description?: string;
  badge?: string;
  sections: LegalSectionDoc[];
  templateVersion: string;
}

export interface LegalBundle {
  associationId: string;
  associationName: string;
  logoUrl: string | null;
  templateVersion: string;
  updatedAt: string | null;
  documents: { mentions: LegalDocument; privacy: LegalDocument };
}

export interface LegalFields {
  legalName: string;
  displayName: string;
  shortName: string;
  purpose: string;
  headOffice: string;
  declaration: string;
  phone: string;
  email: string;
  representativeName: string;
  representativeRole: string;
  representativeLocation: string;
  contactService: string;
  communicationScope: string;
  transparencyBasis: string;
}

export interface LegalSectionForm {
  id: string;
  title: string;
  body: string;
  kicker: string;
}

export interface LegalProfileForm extends LegalFields {
  sections: LegalSectionForm[];
}

export const EMPTY_LEGAL_FIELDS: LegalFields = {
  legalName: '', displayName: '', shortName: '', purpose: '', headOffice: '', declaration: '', phone: '', email: '',
  representativeName: '', representativeRole: '', representativeLocation: '',
  contactService: '', communicationScope: '', transparencyBasis: '',
};

export function emptyLegalForm(): LegalProfileForm {
  return { ...EMPTY_LEGAL_FIELDS, sections: [] };
}

/** Profil stocké (champs facultatifs) → formulaire (chaînes). */
export function toLegalForm(stored: Partial<LegalFields> & { sections?: Array<Partial<LegalSectionForm>> } | null | undefined): LegalProfileForm {
  const f = emptyLegalForm();
  if (!stored) return f;
  (Object.keys(EMPTY_LEGAL_FIELDS) as Array<keyof LegalFields>).forEach((k) => {
    const v = stored[k];
    if (typeof v === 'string') f[k] = v;
  });
  f.sections = (stored.sections ?? []).map((s, i) => ({
    id: s.id || `s${i + 1}`,
    title: s.title ?? '',
    body: s.body ?? '',
    kicker: s.kicker ?? '',
  }));
  return f;
}

/** Formulaire → corps de requête (les chaînes vides sont ignorées côté serveur). */
export function toLegalPayload(f: LegalProfileForm): Record<string, unknown> {
  return { ...f };
}

export interface LegalAdminView extends LegalBundle {
  profile: Partial<LegalFields> & { sections?: Array<Partial<LegalSectionForm>> };
  configured: boolean;
  fallbacks: Partial<Record<keyof LegalFields, string>>;
}

/** Même résolution domaine / code que la page d'inscription (aperçus Vercel ou localhost : ?code=…). */
export function resolveTenantFromLocation(): { domain?: string; code?: string } {
  if (typeof window === 'undefined') return {};
  const urlParams = new URLSearchParams(window.location.search);
  const codeParam = urlParams.get('code') || undefined;
  const domainParam = urlParams.get('domain') || undefined;
  const currentDomain = !codeParam && !domainParam ? window.location.hostname : undefined;
  if (currentDomain === 'localhost' || currentDomain === 'votre-domaine-principal.com') {
    return { domain: undefined, code: codeParam };
  }
  return { domain: domainParam || currentDomain, code: codeParam };
}

export const legalPublicApi = {
  get: (domain?: string, code?: string) => {
    const params = new URLSearchParams();
    if (domain) params.append('domain', domain.toLowerCase().replace(/^www\./, '').trim());
    if (code) params.append('code', code);
    return http<LegalBundle>(`/public/legal?${params.toString()}`, { auth: false });
  },
};

export const legalSuperAdminApi = {
  current: () => http<LegalAdminView>('/legal-profile/current'),
  save: (body: Record<string, unknown>) => http<LegalAdminView>('/legal-profile/current', { method: 'PUT', body }),
  preview: (body: Record<string, unknown>) => http<LegalBundle>('/legal-profile/preview', { method: 'POST', body }),
};

export const legalSystemAdminApi = {
  get: (associationId: string) => http<LegalAdminView>(`/system-admin/legal/associations/${encodeURIComponent(associationId)}`),
  save: (associationId: string, body: Record<string, unknown>) =>
    http<LegalAdminView>(`/system-admin/legal/associations/${encodeURIComponent(associationId)}`, { method: 'PUT', body }),
  /** associationId absent = association pas encore créée (formulaire de déploiement) : on envoie ses `associationFacts`. */
  preview: (input: {
    associationId?: string;
    associationFacts?: {
      name: string; registrationNumber?: string; addressLine1?: string; postalCode?: string; city?: string; country?: string;
    };
    profile: Record<string, unknown>;
  }) =>
    http<LegalBundle>('/system-admin/legal/preview', { method: 'POST', body: input }),
};
