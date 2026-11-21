// web/components/showcase/showcase-icons.tsx
//
// v1.0 — 🆕 NOUVEAU : pictogramme d'un projet SANS photo, choisi d'après les mots de son titre
//   (eau, école, santé, arbre…) ; à défaut, un pictogramme générique. Purement visuel : la photo de
//   couverture du projet, quand elle existe, remplace toujours le pictogramme.
//
import type { ReactNode } from 'react';

export type ProjectIconKind = 'book' | 'water' | 'tree' | 'health' | 'shield' | 'home' | 'spark';

function norm(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function pickProjectIcon(title: string): ProjectIconKind {
  const t = norm(title);
  if (/(eau|forage|puits|potable|irrigation)/.test(t)) return 'water';
  if (/(ecole|educ|classe|scolai|formation|bibliotheque|etudiant|alphabet)/.test(t)) return 'book';
  if (/(sante|medic|hopital|dispensaire|soin|vaccin|maternite)/.test(t)) return 'health';
  if (/(arbre|foret|reboisement|vert|environnement|agricul|jardin|plantation|nature)/.test(t)) return 'tree';
  if (/(securite|protection|paix|droit|solidarite)/.test(t)) return 'shield';
  if (/(logement|maison|habitat|pont|route|batiment|construction|salle|centre)/.test(t)) return 'home';
  return 'spark';
}

export function ProjectGlyph({ kind, size = 30 }: { kind: ProjectIconKind; size?: number }): ReactNode {
  const c = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (kind) {
    case 'book':
      return <svg {...c}><path d="M4 4.5A2.5 2.5 0 016.5 2H20v17H6.5A2.5 2.5 0 004 21.5v-17z" /><path d="M4 19.5A2.5 2.5 0 016.5 17H20" /></svg>;
    case 'water':
      return <svg {...c}><path d="M12 2s7 8.5 7 13a7 7 0 01-14 0c0-4.5 7-13 7-13z" /></svg>;
    case 'tree':
      return <svg {...c}><path d="M12 22v-7" /><path d="M12 15c-3.5 0-6-2.5-6-5.5S8.5 3 12 3s6 2.5 6 5.5S15.5 15 12 15z" /></svg>;
    case 'health':
      return <svg {...c}><path d="M4 12h3l2-5 4 10 2-5h5" /></svg>;
    case 'shield':
      return <svg {...c}><path d="M12 3l7 3v6c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6l7-3z" /><path d="M9 12l2 2 4-4" /></svg>;
    case 'home':
      return <svg {...c}><path d="M3 11l9-8 9 8" /><path d="M5 10v10h14V10" /><path d="M10 20v-6h4v6" /></svg>;
    default:
      return <svg {...c}><path d="M12 3l2.2 5.3L20 9l-4.2 3.8L17 18.5 12 15.6 7 18.5l1.2-5.7L4 9l5.8-.7L12 3z" /></svg>;
  }
}
