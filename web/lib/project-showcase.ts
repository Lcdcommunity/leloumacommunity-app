// web/lib/project-showcase.ts
//
// v1.0 — 🆕 NOUVEAU (vitrine des projets) : règles PURES de la galerie des tableaux de bord (aucun React,
//   aucun appel réseau) : liste des photos d'un projet, ajout des photos du journal d'avancement, choix du couple
//   « Avant / Après », forme du cadre et adresses d'images allégées (Cloudinary).
//   🔧 CORRIGÉ au passage : l'identifiant `coverImageFileId` servait d'adresse d'image (photo cassée) et les
//   pièces jointes non-images (PDF…) pouvaient être affichées comme des photos.
//
import { projectStatusStyle, ProjectStatusStyle } from '../components/projects/project-status';

export interface ShowcasePhoto {
  url: string;
  /** Légende saisie sur la photo, sinon titre de l'actualité du journal. */
  caption: string | null;
  /** Date de l'actualité du journal (les photos de la fiche projet n'ont pas de date). */
  takenAt: string | null;
  source: 'PROJECT' | 'JOURNAL';
  /** Actualité du journal d'origine (sert à repérer « Avant » / « Après » dans son titre). */
  entryTitle: string | null;
}

export interface RawMedia {
  id?: string | null;
  url?: string | null;
  caption?: string | null;
  mimeType?: string | null;
  fileName?: string | null;
}

export interface ProjectMediaSource {
  coverImageFile?: RawMedia | null;
  coverImageFileId?: string | null;
  /** Images seulement, couverture en tête (fournies par `/member/projects`). */
  photos?: RawMedia[] | null;
  /** Repli si `photos` est absent : peut contenir des documents. */
  attachments?: Array<(RawMedia & { file?: RawMedia | null }) | null> | null;
}

export interface JournalLike {
  title: string | null;
  published: boolean;
  publishedAt: string | null;
  createdAt: string;
  photos: RawMedia[];
}

export interface BeforeAfterPair {
  before: number;
  after: number;
}

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|heic)(\?.*)?$/i;
const NON_IMAGE_EXT = /\.(pdf|docx?|xlsx?|pptx?|csv|txt|zip|rar|mp4|mov|mp3)(\?.*)?$/i;

/** Une adresse affichable (absolue, relative à la racine ou locale) — jamais un simple identifiant. */
export function isUrl(value: unknown): value is string {
  return typeof value === 'string' && /^(https?:\/\/|\/|data:image\/|blob:)/i.test(value);
}

function looksLikeImage(media: RawMedia): boolean {
  if (media.mimeType) return media.mimeType.startsWith('image/');
  const probe = media.fileName || media.url || '';
  if (NON_IMAGE_EXT.test(probe) || NON_IMAGE_EXT.test(media.url || '')) return false;
  // Sans type ni extension connue : on garde (certaines adresses de stockage n'ont pas d'extension).
  return IMAGE_EXT.test(probe) || !/\.[a-z0-9]{2,5}$/i.test(probe);
}

function toPhoto(media: RawMedia | null | undefined): ShowcasePhoto | null {
  if (!media || !isUrl(media.url) || !looksLikeImage(media)) return null;
  const caption = media.caption?.trim() || null;
  return { url: media.url, caption, takenAt: null, source: 'PROJECT', entryTitle: null };
}

/** Ajoute des photos en ignorant les doublons (même adresse) ; complète au passage légende et date. */
export function mergePhotos(base: ShowcasePhoto[], extra: ShowcasePhoto[]): ShowcasePhoto[] {
  const out = base.map((p) => ({ ...p }));
  const index = new Map(out.map((p, i) => [p.url, i]));
  for (const photo of extra) {
    const at = index.get(photo.url);
    if (at === undefined) {
      index.set(photo.url, out.length);
      out.push({ ...photo });
    } else {
      const known = out[at];
      out[at] = {
        ...known,
        caption: known.caption ?? photo.caption,
        takenAt: known.takenAt ?? photo.takenAt,
        entryTitle: known.entryTitle ?? photo.entryTitle,
      };
    }
  }
  return out;
}

/** Photos de la fiche projet : couverture d'abord, puis les autres images. */
export function projectPhotos(project: ProjectMediaSource): ShowcasePhoto[] {
  const candidates: RawMedia[] = [];
  if (project.coverImageFile) candidates.push(project.coverImageFile);
  else if (isUrl(project.coverImageFileId)) candidates.push({ url: project.coverImageFileId });

  if (project.photos && project.photos.length > 0) {
    candidates.push(...project.photos);
  } else {
    for (const item of project.attachments ?? []) {
      if (item) candidates.push(item.file ?? item);
    }
  }
  return mergePhotos([], candidates.map(toPhoto).filter((p): p is ShowcasePhoto => p !== null));
}

/** Photos des actualités PUBLIÉES du journal, de la plus ancienne à la plus récente. */
export function journalPhotos(entries: JournalLike[]): ShowcasePhoto[] {
  const dated = entries
    .filter((e) => e.published)
    .map((e) => ({ entry: e, at: e.publishedAt || e.createdAt }))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  const photos: ShowcasePhoto[] = [];
  for (const { entry, at } of dated) {
    const title = entry.title?.trim() || null;
    for (const media of entry.photos ?? []) {
      if (!isUrl(media.url) || !looksLikeImage(media)) continue;
      photos.push({
        url: media.url,
        caption: media.caption?.trim() || title,
        takenAt: at,
        source: 'JOURNAL',
        entryTitle: title,
      });
    }
  }
  return mergePhotos([], photos);
}

const BEFORE_WORD = /^\s*avant(?![\p{L}-])/iu;
const AFTER_WORD = /^\s*apr[eè]s(?![\p{L}-])/iu;
const tagged = (p: ShowcasePhoto, re: RegExp) => re.test(p.caption ?? '') || re.test(p.entryTitle ?? '');
const time = (p: ShowcasePhoto) => (p.takenAt ? Date.parse(p.takenAt) : 0);

/**
 * Couple « Avant / Après » proposé (indices dans `photos`), ou null si rien ne permet une comparaison honnête :
 *   1. une photo nommée « Avant » ET une autre nommée « Après » (légende ou titre d'actualité commençant ainsi) ;
 *   2. sinon, des photos du journal d'au moins deux jours différents : la plus ancienne et la dernière en date.
 * Les photos de la fiche projet, sans date, ne sont jamais déclarées « Avant » d'office.
 */
export function pickBeforeAfter(photos: ShowcasePhoto[]): BeforeAfterPair | null {
  const indexed = photos.map((p, i) => ({ p, i }));

  const named = {
    before: indexed.find((x) => tagged(x.p, BEFORE_WORD)),
    // « Après » : la plus récente des photos ainsi nommées.
    after: indexed
      .filter((x) => tagged(x.p, AFTER_WORD) && !tagged(x.p, BEFORE_WORD))
      .sort((a, b) => time(b.p) - time(a.p))[0],
  };
  if (named.before && named.after) return { before: named.before.i, after: named.after.i };

  const dated = indexed.filter((x) => x.p.takenAt).sort((a, b) => time(a.p) - time(b.p));
  if (dated.length < 2) return null;
  const day = (x: { p: ShowcasePhoto }) => (x.p.takenAt as string).slice(0, 10);
  const first = dated[0];
  const lastDay = day(dated[dated.length - 1]);
  if (day(first) === lastDay) return null;
  const latest = dated.find((x) => day(x) === lastDay) ?? dated[dated.length - 1];
  return { before: first.i, after: latest.i };
}

/**
 * Forme (largeur / hauteur) du cadre d'après la première photo. Bornée : du portrait 3:4 au paysage 3:2.
 * Au-delà, la photo reste entière sur un fond flou.
 */
export function frameRatio(width: number, height: number): number {
  if (!width || !height) return 4 / 3;
  return Math.min(Math.max(width / height, 3 / 4), 3 / 2);
}

/** Remplir le cadre (léger rognage ≤ 7 %) ou montrer la photo entière. */
export function fitFor(photoRatio: number, boxRatio: number): 'cover' | 'contain' {
  if (!photoRatio || !boxRatio) return 'contain';
  const mismatch = Math.abs(photoRatio - boxRatio) / Math.max(photoRatio, boxRatio);
  return mismatch <= 0.07 ? 'cover' : 'contain';
}

const CLOUDINARY = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(v\d+\/.+)$/;

/**
 * Version allégée d'une photo Cloudinary (format et qualité automatiques) : plus rapide sur mobile.
 * Toute autre adresse — ou déjà transformée — est renvoyée telle quelle.
 */
export function sizedUrl(url: string, size: 'thumb' | 'main' | 'full'): string {
  const match = CLOUDINARY.exec(url);
  if (!match) return url;
  const transform = {
    thumb: 'c_fill,g_auto,w_200,h_200,f_auto,q_auto',
    main: 'c_limit,w_1200,h_1600,f_auto,q_auto',
    full: 'c_limit,w_2000,h_2400,f_auto,q_auto',
  }[size];
  return `${match[1]}${transform}/${match[2]}`;
}

/** Champs « photos » d'un projet renvoyé par `/member/projects`, à recopier tels quels pour la vitrine. */
export function pickProjectMedia(raw: unknown): Pick<ProjectMediaSource, 'coverImageFile' | 'photos'> {
  const source = (raw ?? {}) as ProjectMediaSource;
  return {
    coverImageFile: source.coverImageFile ?? null,
    photos: Array.isArray(source.photos) ? source.photos : null,
  };
}

/**
 * Badge de statut des tableaux de bord : configuration commune des 9 statuts (`project-status.ts`) ; sur un
 * tableau de bord (vu par les membres), un projet PROPOSED reste nommé « Proposé » et non « Brouillon ».
 */
export function dashboardStatusStyle(status: string): ProjectStatusStyle {
  const style = projectStatusStyle(status);
  if (status === 'PROPOSED') return { ...style, label: 'Proposé' };
  // Ancien nom encore possible sur de vieilles données.
  if (status === 'DRAFT') return { ...style, label: 'Brouillon' };
  return style;
}
