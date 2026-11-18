// backend/src/modules/legal-profile/legal-platform.constants.ts
//
// v1.0 — 🆕 NOUVEAU : BLOC PLATEFORME (géré par le Grand Chef, NON modifiable par les associations).
//   Une correction ici se propage à toutes les associations au prochain affichage.
//   ⚠️ Texte juridique : à faire relire par un juriste (RGPD, droit applicable) avant usage commercial.
//
export const LEGAL_TEMPLATE_VERSION = '1.0';

export interface HostingProvider {
  role: string;
  name: string;
  address: string;
}

/** Prestataires techniques (mentions légales § Hébergement + clause de responsabilité). */
export const HOSTING_PROVIDERS: HostingProvider[] = [
  { role: 'Nom de domaine (DNS)', name: 'OVH SAS', address: '2 rue Kellermann, 59100 Roubaix, France' },
  { role: "Hébergement de l'application web", name: 'Vercel Inc.', address: '650 California St, San Francisco, CA 94108, États-Unis' },
  { role: 'Hébergement du backend / API', name: 'Render', address: 'Render Services Inc., San Francisco, États-Unis' },
  { role: 'Envoi des emails transactionnels', name: 'Resend (Plus Five Five, Inc.)', address: '2261 Market Street #5039, San Francisco, CA 94114, États-Unis' },
];

/** Crédit du développeur (obligatoire sur chaque site client). */
export const DEVELOPER_CREDIT = {
  name: 'Thierno Doniko',
  path: '/equipe/thierno-doniko',
  location: 'France – Paris',
};
