// web/lib/profile-completion-api.ts
//
// v1.1 — 🆕 AJOUT (page super admin) : `byAntenna` dans les statistiques, `adminTest()` → POST /profile-completion/test.
//
// v1.0 — 🆕 NOUVEAU : client des routes du module backend `profile-completion` (invitation à compléter le profil).
//   Chaque route existe côté API : GET /profile-completion/me (MEMBER) · GET /profile-completion/admin ·
//   PUT /profile-completion/settings · GET /profile-completion/preview · POST /profile-completion/test (SUPER_ADMIN).
//
import { http } from './http';

export type ProfileSection = 'photo' | 'identite' | 'naissance' | 'poste' | 'adresse';

export interface ProfileField {
  code: string;
  label: string;
  section: ProfileSection;
  usage: string;
}

export interface ProfileCompletion {
  /** true = l'alerte du tableau de bord doit s'afficher. */
  show: boolean;
  complete: boolean;
  percent: number;
  total: number;
  filled: number;
  /** Champs indispensables encore vides. */
  missing: ProfileField[];
  /** Tous les champs indispensables (réglage de l'association) : sert à la validation en direct du profil. */
  required: ProfileField[];
}

export interface ProfileCompletionSettings {
  enabled: boolean;
  banner: boolean;
  email: boolean;
  intervalDays: number;
  startAfterDays: number;
  maxPerRun: number;
  requiredFields: string[];
}

export interface ProfileCompletionAdminView {
  settings: ProfileCompletionSettings;
  catalog: Array<{ code: string; label: string; section: ProfileSection }>;
  stats: {
    members: number;
    incomplete: number;
    byField: Record<string, number>;
    byAntenna: Array<{ id: string; name: string; members: number; incomplete: number }>;
  };
  smtpConfigured: boolean;
}

export const profileCompletionApi = {
  me: () => http<ProfileCompletion>('/profile-completion/me'),
  adminLoad: () => http<ProfileCompletionAdminView>('/profile-completion/admin'),
  adminSave: (body: Partial<ProfileCompletionSettings>) =>
    http<ProfileCompletionAdminView>('/profile-completion/settings', { method: 'PUT', body }),
  adminTest: () => http<{ sent: boolean; to?: string; reason: string | null }>('/profile-completion/test', { method: 'POST' }),
  adminPreview: () => http<{ subject: string; html: string; text: string }>('/profile-completion/preview'),
};

/** Lien vers la page de profil, éventuellement ancré sur le bloc concerné. */
export function profileLink(section?: ProfileSection): string {
  return `/member/profile?completer=1${section ? `#pf-${section}` : ''}`;
}
