// backend/src/modules/legal-profile/legal-markup.ts
//
// v1.0 — 🆕 NOUVEAU : mini-balisage des SECTIONS LIBRES (texte simple, modifiable sur mobile).
//   Fonction PURE et testable — aucun HTML produit, jamais d'exécution de code.
//
//   Lignes séparées par une ligne vide = paragraphes (une retombée à la ligne reste dans le paragraphe).
//     - élément            → liste à puces (lignes consécutives)
//     > texte              → encadré mis en avant (lignes consécutives = paragraphes de l'encadré)
//     + Titre | Texte      → carte (lignes consécutives = grille de cartes ; « | » facultatif)
//     ~ texte              → devise / citation en italique
//   Dans tout texte : **gras** et [libellé](/chemin-interne ou https://…) sont interprétés par le rendu.
//
import type { LegalBlock } from './legal.types';

export const MAX_BODY_CHARS = 8000;
const MAX_BLOCKS = 80;

type Kind = 'p' | 'list' | 'cards' | 'highlight' | 'motto';

function lineKind(line: string): { kind: Kind; text: string } {
  if (/^-\s+/.test(line)) return { kind: 'list', text: line.replace(/^-\s+/, '') };
  if (/^>\s?/.test(line)) return { kind: 'highlight', text: line.replace(/^>\s?/, '') };
  if (/^\+\s+/.test(line)) return { kind: 'cards', text: line.replace(/^\+\s+/, '') };
  if (/^~\s+/.test(line)) return { kind: 'motto', text: line.replace(/^~\s+/, '') };
  return { kind: 'p', text: line };
}

export function parseLegalMarkup(raw: string): LegalBlock[] {
  const text = String(raw ?? '').replace(/\r\n?/g, '\n').slice(0, MAX_BODY_CHARS);
  const blocks: LegalBlock[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ kind: 'p', text: paragraph.join(' ').trim() });
    paragraph = [];
  };

  const pushGrouped = (kind: Exclude<Kind, 'p'>, value: string) => {
    flushParagraph();
    const last = blocks[blocks.length - 1];
    if (kind === 'list') {
      if (last?.kind === 'list') last.items.push(value);
      else blocks.push({ kind: 'list', items: [value] });
    } else if (kind === 'highlight') {
      if (last?.kind === 'highlight') last.paragraphs.push(value);
      else blocks.push({ kind: 'highlight', paragraphs: [value] });
    } else if (kind === 'cards') {
      const [title, ...rest] = value.split('|');
      const card = rest.length
        ? { title: title.trim(), text: rest.join('|').trim() }
        : { title: '', text: title.trim() };
      if (last?.kind === 'cards') last.cards.push(card);
      else blocks.push({ kind: 'cards', cards: [card] });
    } else {
      blocks.push({ kind: 'motto', text: value });
    }
  };

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      continue;
    }
    const { kind, text: value } = lineKind(line);
    if (!value) continue;
    if (kind === 'p') paragraph.push(value);
    else pushGrouped(kind, value);
    if (blocks.length >= MAX_BLOCKS) break;
  }
  flushParagraph();
  return blocks.filter((b) => !(b.kind === 'p' && !b.text));
}
