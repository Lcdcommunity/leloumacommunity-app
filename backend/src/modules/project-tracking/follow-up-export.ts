// backend/src/modules/project-tracking/follow-up-export.ts
//
// v1.0 — 🆕 NOUVEAU : transforme les fiches d'un projet suivi en classeur Excel (3 feuilles) :
//   • « Synthèse » : indicateurs clés, répartition par état principal, par antenne, par relevé ;
//   • « Fiches »   : une ligne par fiche (identification, statut, prochain relevé, puis les colonnes de
//                    chaque relevé : date, champs saisis, nombre de photos) ;
//   • « Relevés »  : une ligne par relevé saisi (format « liste », idéal pour filtres et tableaux croisés).
//   Les colonnes viennent de la config du modèle (aucun libellé de reboisement codé en dur).
//   Fonction pure (sans Prisma) : testable seule.
//
import { buildXlsx, XlsxCell, XlsxColumn, XlsxSheet } from './xlsx-writer';
import { FollowUpConfig, FollowUpField, checkpointDueDate, getMaxPhotos } from './follow-up.types';

interface ExportEntry {
  checkpointKey: string;
  observedAt: Date;
  data: unknown;
  _count?: { photos: number };
}

export interface ExportRecord {
  id: string;
  antenna?: { name: string } | null;
  referenceDate: Date;
  info: unknown;
  status: string;
  totalCheckpoints: number;
  entriesCount: number;
  lastState: string | null;
  nextDueAt: Date | null;
  createdAt: Date;
  entries: ExportEntry[];
}

export interface ExportInput {
  associationName: string;
  projectTitle: string;
  followUpName: string;
  subjectLabel: string;
  config: FollowUpConfig;
  records: ExportRecord[];
  now?: Date;
}

const STATUS_LABEL: Record<string, string> = { ACTIVE: 'En cours', COMPLETED: 'Terminée', CLOSED: 'Clôturée' };
const DAY_MS = 86_400_000;

/** Valeur d'une cellule typée selon le champ : nombre, date Excel, libellé d'option ou texte. */
export function fieldCell(field: FollowUpField, data: unknown): XlsxCell {
  const raw = (data && typeof data === 'object' ? (data as Record<string, unknown>)[field.key] : undefined) as unknown;
  if (raw === undefined || raw === null || raw === '') return null;
  switch (field.type) {
    case 'number':
      return typeof raw === 'number' ? raw : Number(raw);
    case 'date': {
      const d = new Date(String(raw));
      return Number.isNaN(d.getTime()) ? String(raw) : d;
    }
    case 'select':
      return field.options?.find((o) => o.value === String(raw))?.label ?? String(raw);
    default:
      return String(raw);
  }
}

function recordTitle(config: FollowUpConfig, info: unknown): string {
  const keys = config.titleFieldKeys?.length ? config.titleFieldKeys : config.infoFields.slice(0, 2).map((f) => f.key);
  const src = (info && typeof info === 'object' ? info : {}) as Record<string, unknown>;
  return keys.map((k) => src[k]).filter((v) => v !== undefined && v !== null && v !== '').join(' · ');
}

export function buildProjectWorkbook(input: ExportInput): Buffer {
  const { config, records } = input;
  const now = input.now ?? new Date();
  const cps = [...config.checkpoints].sort((a, b) => a.offsetMonths - b.offsetMonths);
  const withPhotos = getMaxPhotos(config) > 0;
  const primary = config.entryFields.find((f) => f.key === config.primaryEntryFieldKey);
  const stateLabel = (v: string | null) => (v ? primary?.options?.find((o) => o.value === v)?.label ?? v : '');

  // ── Feuille « Fiches » ────────────────────────────────────────────────────
  const fichesCols: XlsxColumn[] = [
    { header: 'Antenne', width: 18 },
    ...config.infoFields.map((f) => ({ header: f.label, width: 22 })),
    { header: config.referenceDateLabel, width: 15 },
    { header: 'Statut', width: 13 },
    { header: 'Relevés faits', width: 12 },
    { header: primary ? `Dernier : ${primary.label}` : 'Dernier état', width: 24 },
    { header: 'Prochain relevé prévu', width: 16 },
    { header: 'En retard', width: 10 },
    { header: 'Fiche créée le', width: 14 },
  ];
  for (const cp of cps) {
    fichesCols.push({ header: `${cp.label} — observé le`, width: 14 });
    for (const f of config.entryFields) fichesCols.push({ header: `${cp.label} — ${f.label}`, width: f.type === 'textarea' ? 34 : 20 });
    if (withPhotos) fichesCols.push({ header: `${cp.label} — photos`, width: 9 });
  }

  const fichesRows: XlsxCell[][] = records.map((r) => {
    const byKey = new Map(r.entries.map((e) => [e.checkpointKey, e]));
    const overdue = r.status === 'ACTIVE' && !!r.nextDueAt && r.nextDueAt < now;
    const row: XlsxCell[] = [
      r.antenna?.name ?? '',
      ...config.infoFields.map((f) => fieldCell(f, r.info)),
      r.referenceDate,
      STATUS_LABEL[r.status] ?? r.status,
      `${r.entriesCount} / ${r.totalCheckpoints}`,
      stateLabel(r.lastState),
      r.nextDueAt,
      overdue ? 'Oui' : 'Non',
      r.createdAt,
    ];
    for (const cp of cps) {
      const e = byKey.get(cp.key);
      row.push(e ? e.observedAt : null);
      for (const f of config.entryFields) row.push(e ? fieldCell(f, e.data) : null);
      if (withPhotos) row.push(e ? e._count?.photos ?? 0 : null);
    }
    return row;
  });

  // ── Feuille « Relevés » ───────────────────────────────────────────────────
  const releveCols: XlsxColumn[] = [
    { header: config.infoFields.length ? `${input.subjectLabel}` : 'Fiche', width: 28 },
    { header: 'Antenne', width: 18 },
    { header: 'Relevé', width: 16 },
    { header: 'Prévu le', width: 13 },
    { header: 'Observé le', width: 13 },
    { header: 'Écart (jours)', width: 12 },
    ...config.entryFields.map((f) => ({ header: f.label, width: f.type === 'textarea' ? 40 : 22 })),
    ...(withPhotos ? [{ header: 'Photos', width: 8 }] : []),
  ];
  const cpByKey = new Map(cps.map((c) => [c.key, c]));
  const releveRows: XlsxCell[][] = [];
  for (const r of records) {
    const title = recordTitle(config, r.info);
    const ordered = [...r.entries].sort(
      (a, b) => (cpByKey.get(a.checkpointKey)?.offsetMonths ?? 0) - (cpByKey.get(b.checkpointKey)?.offsetMonths ?? 0),
    );
    for (const e of ordered) {
      const cp = cpByKey.get(e.checkpointKey);
      const due = cp ? checkpointDueDate(r.referenceDate, cp) : null;
      const gap = due ? Math.round((Date.UTC(e.observedAt.getUTCFullYear(), e.observedAt.getUTCMonth(), e.observedAt.getUTCDate()) - due.getTime()) / DAY_MS) : null;
      releveRows.push([
        title,
        r.antenna?.name ?? '',
        cp?.label ?? e.checkpointKey,
        due,
        e.observedAt,
        gap,
        ...config.entryFields.map((f) => fieldCell(f, e.data)),
        ...(withPhotos ? [e._count?.photos ?? 0] : []),
      ]);
    }
  }

  // ── Feuille « Synthèse » ──────────────────────────────────────────────────
  const total = records.length;
  const completed = records.filter((r) => r.status === 'COMPLETED').length;
  const overdue = records.filter((r) => r.status === 'ACTIVE' && r.nextDueAt && r.nextDueAt < now).length;
  const entries = records.reduce((a, r) => a + r.entriesCount, 0);
  const expected = total * cps.length;

  const synth: XlsxCell[][] = [
    ['Association', input.associationName],
    ['Projet', input.projectTitle],
    ['Suivi', input.followUpName],
    ['Export du', now],
    ['', ''],
    ['Nombre de fiches', total],
    ['Fiches terminées', completed],
    ['Fiches avec un relevé en retard', overdue],
    ['Relevés saisis', entries],
    ['Relevés attendus (au total)', expected],
    ['Avancement des relevés (%)', expected > 0 ? Math.round((entries / expected) * 1000) / 10 : 0],
    ['', ''],
  ];

  if (primary) {
    synth.push([`Répartition — ${primary.label}`, 'Fiches']);
    const counts = new Map<string, number>();
    for (const r of records) {
      const k = r.lastState ? stateLabel(r.lastState) : 'Pas encore de relevé';
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    for (const [k, n] of [...counts.entries()].sort((a, b) => b[1] - a[1])) synth.push([k, n]);
    synth.push(['', '']);
  }

  const byAntenna = new Map<string, number>();
  for (const r of records) byAntenna.set(r.antenna?.name ?? '—', (byAntenna.get(r.antenna?.name ?? '—') ?? 0) + 1);
  if (byAntenna.size > 0) {
    synth.push(['Par antenne', 'Fiches']);
    for (const [k, n] of [...byAntenna.entries()].sort((a, b) => b[1] - a[1])) synth.push([k, n]);
    synth.push(['', '']);
  }

  synth.push(['Relevés saisis par point de contrôle', 'Saisis']);
  for (const cp of cps) {
    synth.push([cp.label, records.reduce((a, r) => a + (r.entries.some((e) => e.checkpointKey === cp.key) ? 1 : 0), 0)]);
  }

  const sheets: XlsxSheet[] = [
    { name: 'Synthèse', columns: [{ header: 'Indicateur', width: 42 }, { header: 'Valeur', width: 36 }], rows: synth },
    { name: 'Fiches', columns: fichesCols, rows: fichesRows },
    { name: 'Relevés', columns: releveCols, rows: releveRows },
  ];
  return buildXlsx(sheets);
}
