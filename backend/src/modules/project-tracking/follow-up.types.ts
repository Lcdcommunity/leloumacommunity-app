// backend/src/modules/project-tracking/follow-up.types.ts
//
// v1.1 — 🔥 CORRIGÉ : photos par relevé. Nouveau paramètre de modèle `maxPhotosPerEntry` (0 = pas de
//   photo, 10 max ; défaut 4 quand il est absent, donc les modèles/fiches existants gagnent la
//   fonction sans migration de données) + `getMaxPhotos()`.
//
// v1.0 — 🆕 NOUVEAU : types, modèle par défaut « Reboisement » et utilitaires PURS (sans Prisma)
//   du module de suivi de projet. Un « modèle de fiche » (FollowUpConfig) décrit :
//     • infoFields      : les champs d'identification de la fiche (école, élève, espèce…)
//     • referenceDateLabel : libellé de la date de départ (ex. « Date de plantation »)
//     • checkpoints     : le calendrier des relevés (décalage en mois depuis la date de départ)
//     • entryFields     : les champs saisis à chaque relevé (état, entretien, observations…)
//   Ainsi un futur projet (puits, élevage, formation…) ne demande aucun changement de code.
//
import { BadRequestException } from '@nestjs/common';

export type FieldType = 'text' | 'textarea' | 'select' | 'number' | 'date';
export type Tone = 'good' | 'warn' | 'bad';

export interface FollowUpOption {
  value: string;
  label: string;
  tone?: Tone;
}

export interface FollowUpField {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  placeholder?: string;
  options?: FollowUpOption[];
}

export interface FollowUpCheckpoint {
  key: string;
  label: string;
  offsetMonths: number;
}

export interface FollowUpConfig {
  referenceDateLabel: string;
  infoFields: FollowUpField[];
  checkpoints: FollowUpCheckpoint[];
  entryFields: FollowUpField[];
  /** Champ « select » des relevés dont la valeur résume l'état de la fiche (liste + statistiques). */
  primaryEntryFieldKey?: string;
  /** Champs d'identification composant le titre d'une carte (par défaut : les deux premiers). */
  titleFieldKeys?: string[];
  /** Nombre maximal de photos par relevé (0 = désactivé). Défaut : DEFAULT_MAX_PHOTOS. */
  maxPhotosPerEntry?: number;
}

export const DEFAULT_MAX_PHOTOS = 4;
export const HARD_MAX_PHOTOS = 10;

/** Nombre de photos autorisées par relevé pour une config (tolère les anciennes configs sans le paramètre). */
export function getMaxPhotos(config: FollowUpConfig): number {
  const n = Number(config.maxPhotosPerEntry);
  if (config.maxPhotosPerEntry === undefined || config.maxPhotosPerEntry === null || !Number.isFinite(n)) {
    return DEFAULT_MAX_PHOTOS;
  }
  return Math.max(0, Math.min(Math.floor(n), HARD_MAX_PHOTOS));
}

export const FIELD_TYPES: FieldType[] = ['text', 'textarea', 'select', 'number', 'date'];
export const TONES: Tone[] = ['good', 'warn', 'bad'];

const KEY_RE = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;
const MAX_TEXT = 2000;

/** Modèle livré par défaut : fiche « Programme de reboisement à Lélouma ». */
export const DEFAULT_REFORESTATION = {
  code: 'reboisement',
  name: 'Programme de reboisement',
  description: 'Un arbre = une fiche : école, élève, espèce, puis relevés à 1, 3, 6 et 12 mois sur deux ans.',
  subjectLabel: 'Arbre',
  config: {
    referenceDateLabel: 'Date de plantation',
    infoFields: [
      { key: 'school', label: "Nom de l'école", type: 'text', required: true },
      { key: 'student', label: "Nom de l'élève", type: 'text', required: true },
      { key: 'classe', label: 'Classe', type: 'text' },
      { key: 'species', label: "Espèce d'arbre", type: 'text', required: true },
      { key: 'treeName', label: "Nom de l'arbre", type: 'text' },
    ],
    checkpoints: [
      { key: 'm1', label: '1 mois', offsetMonths: 1 },
      { key: 'm3', label: '3 mois', offsetMonths: 3 },
      { key: 'm6', label: '6 mois', offsetMonths: 6 },
      { key: 'm12', label: '12 mois', offsetMonths: 12 },
      { key: 'y2m1', label: 'An 2 · 1 mois', offsetMonths: 13 },
      { key: 'y2m3', label: 'An 2 · 3 mois', offsetMonths: 15 },
      { key: 'y2m6', label: 'An 2 · 6 mois', offsetMonths: 18 },
      { key: 'y2m12', label: 'An 2 · 12 mois', offsetMonths: 24 },
    ],
    entryFields: [
      {
        key: 'state',
        label: "État de l'arbre",
        type: 'select',
        required: true,
        options: [
          { value: 'alive_good', label: 'Vivant, en bonne santé', tone: 'good' },
          { value: 'alive_weak', label: 'Vivant, fragile', tone: 'warn' },
          { value: 'sick', label: 'Malade', tone: 'warn' },
          { value: 'replaced', label: 'Remplacé', tone: 'warn' },
          { value: 'dead', label: 'Mort', tone: 'bad' },
        ],
      },
      { key: 'maintenance', label: 'Entretien réalisé', type: 'textarea', placeholder: 'Arrosage, protection, désherbage…' },
      { key: 'observations', label: 'Observations', type: 'textarea' },
    ],
    primaryEntryFieldKey: 'state',
    titleFieldKeys: ['student', 'treeName'],
    maxPhotosPerEntry: 4,
  } as FollowUpConfig,
};

// ─── Dates ───────────────────────────────────────────────────────────────────

/** Ajoute des mois en UTC, en bornant au dernier jour du mois (31 janv. + 1 mois = 28/29 févr.). */
export function addMonthsUtc(date: Date, months: number): Date {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + months;
  const day = date.getUTCDate();
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, lastDay)));
}

/** Date « jour » normalisée à minuit UTC (les dates saisies sont des jours calendaires). */
export function parseDay(value: unknown, label = 'Date'): Date {
  if (typeof value !== 'string' && !(value instanceof Date)) {
    throw new BadRequestException(`${label} invalide.`);
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`${label} invalide.`);
  const year = d.getUTCFullYear();
  if (year < 2000 || year > 2100) throw new BadRequestException(`${label} hors limites.`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function checkpointDueDate(reference: Date, cp: FollowUpCheckpoint): Date {
  return addMonthsUtc(reference, cp.offsetMonths);
}

// ─── Texte ───────────────────────────────────────────────────────────────────

export function normalizeText(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSearchText(config: FollowUpConfig, info: Record<string, unknown>): string {
  return normalizeText(
    config.infoFields
      .map((f) => (info[f.key] === undefined || info[f.key] === null ? '' : String(info[f.key])))
      .filter(Boolean)
      .join(' '),
  );
}

// ─── Validation de la configuration (création / modification d'un modèle) ───

function assertString(v: unknown, label: string, max = 120): string {
  if (typeof v !== 'string' || !v.trim()) throw new BadRequestException(`${label} obligatoire.`);
  const t = v.trim();
  if (t.length > max) throw new BadRequestException(`${label} trop long (${max} caractères max).`);
  return t;
}

function parseFields(raw: unknown, section: string, requireOne: boolean): FollowUpField[] {
  if (!Array.isArray(raw)) throw new BadRequestException(`${section} : liste de champs attendue.`);
  if (requireOne && raw.length === 0) throw new BadRequestException(`${section} : au moins un champ est requis.`);
  if (raw.length > 30) throw new BadRequestException(`${section} : 30 champs maximum.`);
  const seen = new Set<string>();
  return raw.map((r, i) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const key = assertString(o.key, `${section} #${i + 1} : identifiant`, 40);
    if (!KEY_RE.test(key)) {
      throw new BadRequestException(`${section} #${i + 1} : identifiant invalide (lettres, chiffres et _, commençant par une lettre).`);
    }
    if (seen.has(key)) throw new BadRequestException(`${section} : identifiant « ${key} » en double.`);
    seen.add(key);
    const type = o.type as FieldType;
    if (!FIELD_TYPES.includes(type)) throw new BadRequestException(`${section} « ${key} » : type invalide.`);
    const field: FollowUpField = {
      key,
      label: assertString(o.label, `${section} « ${key} » : libellé`, 80),
      type,
      required: o.required === true,
    };
    if (typeof o.placeholder === 'string' && o.placeholder.trim()) field.placeholder = o.placeholder.trim().slice(0, 120);
    if (type === 'select') {
      if (!Array.isArray(o.options) || o.options.length < 2) {
        throw new BadRequestException(`${section} « ${key} » : au moins 2 options requises.`);
      }
      if (o.options.length > 20) throw new BadRequestException(`${section} « ${key} » : 20 options maximum.`);
      const vals = new Set<string>();
      field.options = o.options.map((op: any, j: number) => {
        const value = assertString(op?.value, `${section} « ${key} » option #${j + 1} : valeur`, 60);
        if (vals.has(value)) throw new BadRequestException(`${section} « ${key} » : valeur « ${value} » en double.`);
        vals.add(value);
        const tone = op?.tone as Tone | undefined;
        if (tone !== undefined && !TONES.includes(tone)) {
          throw new BadRequestException(`${section} « ${key} » option « ${value} » : ton invalide.`);
        }
        return { value, label: assertString(op?.label, `${section} « ${key} » option « ${value} » : libellé`, 80), ...(tone ? { tone } : {}) };
      });
    }
    return field;
  });
}

export function validateConfig(raw: unknown): FollowUpConfig {
  if (!raw || typeof raw !== 'object') throw new BadRequestException('Configuration du modèle manquante.');
  const o = raw as Record<string, unknown>;

  const infoFields = parseFields(o.infoFields, 'Champs de la fiche', true);
  const entryFields = parseFields(o.entryFields, 'Champs des relevés', true);

  if (!Array.isArray(o.checkpoints) || o.checkpoints.length === 0) {
    throw new BadRequestException('Au moins un relevé (point de contrôle) est requis.');
  }
  if (o.checkpoints.length > 60) throw new BadRequestException('60 relevés maximum.');
  const cpKeys = new Set<string>();
  const checkpoints = o.checkpoints.map((c: any, i: number) => {
    const key = assertString(c?.key, `Relevé #${i + 1} : identifiant`, 40);
    if (!KEY_RE.test(key)) throw new BadRequestException(`Relevé #${i + 1} : identifiant invalide.`);
    if (cpKeys.has(key)) throw new BadRequestException(`Relevé : identifiant « ${key} » en double.`);
    cpKeys.add(key);
    const offset = Number(c?.offsetMonths);
    if (!Number.isInteger(offset) || offset < 0 || offset > 240) {
      throw new BadRequestException(`Relevé « ${key} » : le décalage doit être un nombre entier de mois (0 à 240).`);
    }
    return { key, label: assertString(c?.label, `Relevé « ${key} » : libellé`, 60), offsetMonths: offset };
  });
  checkpoints.sort((a, b) => a.offsetMonths - b.offsetMonths);

  let primaryEntryFieldKey: string | undefined;
  if (o.primaryEntryFieldKey !== undefined && o.primaryEntryFieldKey !== null && o.primaryEntryFieldKey !== '') {
    const f = entryFields.find((x) => x.key === o.primaryEntryFieldKey);
    if (!f || f.type !== 'select') {
      throw new BadRequestException("Le champ d'état principal doit être un champ « liste » des relevés.");
    }
    primaryEntryFieldKey = f.key;
  }

  let titleFieldKeys: string[] | undefined;
  if (Array.isArray(o.titleFieldKeys)) {
    titleFieldKeys = o.titleFieldKeys.filter((k): k is string => typeof k === 'string' && infoFields.some((f) => f.key === k)).slice(0, 3);
    if (titleFieldKeys.length === 0) titleFieldKeys = undefined;
  }

  let maxPhotosPerEntry = DEFAULT_MAX_PHOTOS;
  if (o.maxPhotosPerEntry !== undefined && o.maxPhotosPerEntry !== null && o.maxPhotosPerEntry !== '') {
    const n = Number(o.maxPhotosPerEntry);
    if (!Number.isInteger(n) || n < 0 || n > HARD_MAX_PHOTOS) {
      throw new BadRequestException(`Photos par relevé : un nombre entier de 0 à ${HARD_MAX_PHOTOS}.`);
    }
    maxPhotosPerEntry = n;
  }

  return {
    referenceDateLabel: assertString(o.referenceDateLabel, 'Libellé de la date de départ', 60),
    infoFields,
    checkpoints,
    entryFields,
    ...(primaryEntryFieldKey ? { primaryEntryFieldKey } : {}),
    ...(titleFieldKeys ? { titleFieldKeys } : {}),
    maxPhotosPerEntry,
  };
}

/** Relit une config stockée en base (JSON) en type fort. Elle a été validée à l'écriture. */
export function readConfig(json: unknown): FollowUpConfig {
  return json as FollowUpConfig;
}

// ─── Validation des valeurs saisies (fiche / relevé) ────────────────────────

export function validateValues(
  fields: FollowUpField[],
  input: unknown,
  label: string,
): Record<string, string | number> {
  const src = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out: Record<string, string | number> = {};

  for (const f of fields) {
    const raw = src[f.key];
    const empty = raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '');
    if (empty) {
      if (f.required) throw new BadRequestException(`${label} : « ${f.label} » est obligatoire.`);
      continue;
    }
    switch (f.type) {
      case 'number': {
        const n = typeof raw === 'number' ? raw : Number(String(raw).replace(',', '.'));
        if (!Number.isFinite(n) || Math.abs(n) > 1e12) throw new BadRequestException(`${label} : « ${f.label} » doit être un nombre.`);
        out[f.key] = n;
        break;
      }
      case 'date': {
        out[f.key] = parseDay(raw, `${label} : « ${f.label} »`).toISOString().slice(0, 10);
        break;
      }
      case 'select': {
        const v = String(raw);
        if (!f.options?.some((op) => op.value === v)) {
          throw new BadRequestException(`${label} : valeur invalide pour « ${f.label} ».`);
        }
        out[f.key] = v;
        break;
      }
      default: {
        const t = String(raw).trim();
        if (t.length > MAX_TEXT) throw new BadRequestException(`${label} : « ${f.label} » trop long (${MAX_TEXT} caractères max).`);
        out[f.key] = t;
      }
    }
  }
  return out;
}

// ─── Recalcul des compteurs d'une fiche ─────────────────────────────────────

export interface RecordDerived {
  entriesCount: number;
  totalCheckpoints: number;
  nextDueAt: Date | null;
  status: 'ACTIVE' | 'COMPLETED';
  lastState: string | null;
  lastStateTone: string | null;
  lastEntryAt: Date | null;
}

/**
 * Calcule les compteurs dénormalisés d'une fiche à partir de ses relevés.
 * `lastState` = valeur du champ d'état principal du relevé le plus avancé dans le calendrier.
 */
export function deriveRecord(
  config: FollowUpConfig,
  referenceDate: Date,
  entries: { checkpointKey: string; observedAt: Date; data: unknown }[],
): RecordDerived {
  const done = new Map(entries.map((e) => [e.checkpointKey, e]));
  const ordered = [...config.checkpoints].sort((a, b) => a.offsetMonths - b.offsetMonths);

  const next = ordered.find((c) => !done.has(c.key));
  const nextDueAt = next ? checkpointDueDate(referenceDate, next) : null;

  let lastState: string | null = null;
  let lastStateTone: string | null = null;
  const pk = config.primaryEntryFieldKey;
  if (pk) {
    for (let i = ordered.length - 1; i >= 0; i--) {
      const e = done.get(ordered[i].key);
      if (!e) continue;
      const v = (e.data as Record<string, unknown> | null)?.[pk];
      if (typeof v === 'string') {
        const field = config.entryFields.find((f) => f.key === pk);
        const opt = field?.options?.find((o) => o.value === v);
        lastState = v;
        lastStateTone = opt?.tone ?? null;
      }
      break;
    }
  }

  const lastEntryAt = entries.reduce<Date | null>(
    (acc, e) => (!acc || e.observedAt > acc ? e.observedAt : acc),
    null,
  );

  return {
    entriesCount: entries.length,
    totalCheckpoints: ordered.length,
    nextDueAt,
    status: !next && ordered.length > 0 ? 'COMPLETED' : 'ACTIVE',
    lastState,
    lastStateTone,
    lastEntryAt,
  };
}
