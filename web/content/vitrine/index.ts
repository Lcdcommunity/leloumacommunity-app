// web/content/vitrine/index.ts
//
// v1.0 — 🆕 NOUVEAU : registre des vitrines publiques. Seuls les domaines listés dans un fichier de
//   contenu affichent une vitrine ; les autres (console Grand Chef comprise) ne changent pas.
//
import { leloumaCommunity } from './leloumacommunity';
import type { VitrineContent } from './types';

const VITRINES: VitrineContent[] = [leloumaCommunity];

export function getVitrine(host: string): VitrineContent | null {
  const clean = host.toLowerCase().split(':')[0].replace(/^www\./, '');
  return VITRINES.find((v) => v.domains.includes(clean)) ?? null;
}

export type { VitrineContent, VitrinePhoto } from './types';
