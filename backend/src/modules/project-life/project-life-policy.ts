// backend/src/modules/project-life/project-life-policy.ts
//
// v1.1 — 🆕 AJOUT : réglage `projects.fundingLedger` (comptabiliser un fonds reçu dans la caisse de l'antenne) et règle
//   pure `fundingLedgerBlockReason`.
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : règles PURES (sans base de données, testables) du module
//   « vie du projet » : journal d'avancement, jalons, financeurs / fonds collectés et indicateurs de cohérence
//   (avancement réel vs calendrier vs budget).
//   Aucune valeur métier n'est figée dans le code : les seuils d'alerte sont des paramètres (`InsightThresholds`)
//   surchargeables par association via `AssociationSetting` clé `projects.insights`.
//
import { BadRequestException } from '@nestjs/common';

/* ───────────────────────── Saisies ───────────────────────── */

/** 0..100 entier ; undefined = inchangé ; null/'' = effacé ; 400 si invalide. */
export function progressPatch(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 100) {
    throw new BadRequestException("L'avancement doit être un nombre entre 0 et 100.");
  }
  return Math.round(n);
}

export function cleanText(raw: unknown, field: string, opts: { required?: boolean; max: number }): string | null | undefined {
  if (raw === undefined) {
    if (opts.required) throw new BadRequestException(`${field} est obligatoire.`);
    return undefined;
  }
  if (raw === null) {
    if (opts.required) throw new BadRequestException(`${field} est obligatoire.`);
    return null;
  }
  if (typeof raw !== 'string') throw new BadRequestException(`${field} est invalide.`);
  const v = raw.trim();
  if (!v) {
    if (opts.required) throw new BadRequestException(`${field} est obligatoire.`);
    return null;
  }
  if (v.length > opts.max) throw new BadRequestException(`${field} est trop long (${opts.max} caractères maximum).`);
  return v;
}

/** Date ISO ; undefined = inchangé ; ''/null = effacé ; 400 si invalide. */
export function optionalDate(raw: unknown, field: string): Date | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  const d = new Date(String(raw));
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`${field} : date invalide.`);
  return d;
}

/** Montant strictement positif, 2 décimales, plafonné à la colonne Decimal(14,2). */
export function positiveAmount(raw: unknown, field = 'Le montant'): number {
  const n = typeof raw === 'string' ? Number(raw.replace(',', '.')) : Number(raw);
  if (!Number.isFinite(n) || n <= 0 || n > 999_999_999_999.99) {
    throw new BadRequestException(`${field} doit être strictement positif.`);
  }
  return Math.round(n * 100) / 100;
}

/* ───────────────────────── Jalons ───────────────────────── */

export interface MilestoneLite {
  id: string;
  title: string;
  dueDate: Date | null;
  completedAt: Date | null;
}

export type MilestoneState = 'DONE' | 'LATE' | 'UPCOMING' | 'UNDATED';

export function milestoneState(m: Pick<MilestoneLite, 'dueDate' | 'completedAt'>, now: Date): MilestoneState {
  if (m.completedAt) return 'DONE';
  if (!m.dueDate) return 'UNDATED';
  return m.dueDate.getTime() < startOfDay(now).getTime() ? 'LATE' : 'UPCOMING';
}

function startOfDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export interface MilestonesSummary {
  total: number;
  done: number;
  late: number;
  percent: number | null;
  next: { id: string; title: string; dueDate: string } | null;
}

export function summarizeMilestones(list: MilestoneLite[], now: Date): MilestonesSummary {
  const total = list.length;
  const done = list.filter((m) => m.completedAt).length;
  const late = list.filter((m) => milestoneState(m, now) === 'LATE').length;
  const upcoming = list
    .filter((m) => milestoneState(m, now) === 'UPCOMING' && m.dueDate)
    .sort((a, b) => (a.dueDate as Date).getTime() - (b.dueDate as Date).getTime())[0];
  return {
    total,
    done,
    late,
    percent: total > 0 ? Math.round((done / total) * 100) : null,
    next: upcoming ? { id: upcoming.id, title: upcoming.title, dueDate: (upcoming.dueDate as Date).toISOString() } : null,
  };
}

/* ───────────────────────── Financeurs ───────────────────────── */

export interface FundingRow {
  status: 'PLEDGED' | 'RECEIVED' | string;
  currency: string;
  amount: number;
}

export interface FundingSummary {
  currency: string;
  /** Fonds effectivement reçus (devise du projet). */
  received: number;
  /** Promesses non encore encaissées. */
  pledged: number;
  /** Nombre de financements (toutes devises). */
  count: number;
  /** Budget prévu − fonds reçus (null si pas de budget). Négatif = excédent de financement. */
  gap: number | null;
  /** Part du budget couverte par les fonds reçus, 0..100+ (null si pas de budget). */
  coveragePercent: number | null;
  /** Part couverte si toutes les promesses sont tenues. */
  coverageWithPledgesPercent: number | null;
  /** Lignes dans une autre devise que le projet (jamais additionnées). */
  foreignCount: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function computeFundingSummary(input: { planned: number | null; currency: string; rows: FundingRow[] }): FundingSummary {
  let received = 0;
  let pledged = 0;
  let foreign = 0;
  for (const r of input.rows) {
    if (r.currency !== input.currency) {
      foreign += 1;
      continue;
    }
    if (r.status === 'RECEIVED') received += Number(r.amount);
    else if (r.status === 'PLEDGED') pledged += Number(r.amount);
  }
  const planned = input.planned && input.planned > 0 ? input.planned : null;
  return {
    currency: input.currency,
    received: r2(received),
    pledged: r2(pledged),
    count: input.rows.length,
    gap: planned === null ? null : r2(planned - received),
    coveragePercent: planned === null ? null : Math.round((received / planned) * 100),
    coverageWithPledgesPercent: planned === null ? null : Math.round(((received + pledged) / planned) * 100),
    foreignCount: foreign,
  };
}

export const FUNDER_TYPES = ['MEMBERS', 'ANTENNA', 'PARTNER', 'DONOR', 'GRANT', 'OTHER'] as const;
export type FunderTypeValue = (typeof FUNDER_TYPES)[number];

export const FUNDER_TYPE_LABELS: Record<FunderTypeValue, string> = {
  MEMBERS: 'Membres',
  ANTENNA: 'Antenne',
  PARTNER: 'Partenaire',
  DONOR: 'Donateur',
  GRANT: 'Subvention',
  OTHER: 'Autre',
};

export function parseFunderType(raw: unknown): FunderTypeValue | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'string' && (FUNDER_TYPES as readonly string[]).includes(raw)) return raw as FunderTypeValue;
  throw new BadRequestException('Type de financeur invalide.');
}

/* ───────────────────────── Comptabilisation des fonds (ledger) ───────────────────────── */

export interface FundingLedgerSettings {
  /** false = la comptabilisation dans la caisse est désactivée pour l'association. */
  enabled: boolean;
  /** Case « comptabiliser » cochée par défaut dans le formulaire. */
  defaultChecked: boolean;
  /** Types de financeurs JAMAIS comptabilisés (ex. ANTENNA : l'argent vient déjà de la caisse de l'antenne). */
  excludedTypes: string[];
}

export const DEFAULT_FUNDING_LEDGER: FundingLedgerSettings = { enabled: true, defaultChecked: false, excludedTypes: ['ANTENNA'] };

export function resolveFundingLedgerSettings(raw: unknown): FundingLedgerSettings {
  const out: FundingLedgerSettings = { ...DEFAULT_FUNDING_LEDGER, excludedTypes: [...DEFAULT_FUNDING_LEDGER.excludedTypes] };
  if (raw && typeof raw === 'object') {
    const r = raw as Record<string, unknown>;
    if (typeof r.enabled === 'boolean') out.enabled = r.enabled;
    if (typeof r.defaultChecked === 'boolean') out.defaultChecked = r.defaultChecked;
    if (Array.isArray(r.excludedTypes)) {
      out.excludedTypes = r.excludedTypes.filter((t): t is string => typeof t === 'string' && (FUNDER_TYPES as readonly string[]).includes(t));
    }
  }
  return out;
}

/** Motif pour lequel un fonds ne peut pas être comptabilisé, ou null s'il le peut. */
export function fundingLedgerBlockReason(
  settings: FundingLedgerSettings,
  funderType: string,
  antennaId: string | null,
): string | null {
  if (!settings.enabled) return "La comptabilisation des fonds dans la caisse est désactivée pour cette association.";
  if (settings.excludedTypes.includes(funderType)) {
    return 'Ce type de financeur n’est pas comptabilisé (l’argent est déjà dans la caisse de l’association).';
  }
  if (!antennaId) return 'Rattache d’abord le projet à une antenne : la caisse est tenue par antenne.';
  return null;
}

/* ───────────────────────── Avancement & cohérence ───────────────────────── */

export interface InsightThresholds {
  /** Écart (points) budget réalisé − avancement au-delà duquel on alerte. */
  budgetAheadPoints: number;
  /** Écart (points) calendrier écoulé − avancement au-delà duquel on alerte. */
  scheduleBehindPoints: number;
  /** Jours sans actualité publiée avant d'alerter un projet « en cours ». */
  staleJournalDays: number;
}

export const DEFAULT_INSIGHT_THRESHOLDS: InsightThresholds = {
  budgetAheadPoints: 20,
  scheduleBehindPoints: 20,
  staleJournalDays: 30,
};

/** Fusionne la valeur stockée (JSON libre) avec les défauts ; toute valeur invalide est ignorée. */
export function resolveInsightThresholds(raw: unknown): InsightThresholds {
  const out = { ...DEFAULT_INSIGHT_THRESHOLDS };
  if (raw && typeof raw === 'object') {
    for (const k of Object.keys(out) as Array<keyof InsightThresholds>) {
      const v = (raw as Record<string, unknown>)[k];
      if (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 10_000) out[k] = v;
    }
  }
  return out;
}

export type InsightLevel = 'INFO' | 'WARN' | 'ALERT';
export interface Insight {
  code:
    | 'BUDGET_AHEAD_OF_PROGRESS'
    | 'SCHEDULE_BEHIND'
    | 'PAST_END_DATE'
    | 'MILESTONES_LATE'
    | 'JOURNAL_STALE'
    | 'FUNDING_GAP'
    | 'ON_TRACK';
  level: InsightLevel;
  message: string;
}

export interface ProgressInput {
  status: string;
  startDate: Date | null;
  endDate: Date | null;
  /** Dernier pourcentage publié dans le journal (null si aucun). */
  journalPercent: number | null;
  lastJournalAt: Date | null;
  milestones: MilestoneLite[];
  /** Taux d'exécution budgétaire 0..100+ (null si pas de budget). */
  budgetPercent: number | null;
  /** Couverture du budget par les fonds reçus (null si pas de budget). */
  fundingCoveragePercent: number | null;
  now: Date;
  thresholds?: InsightThresholds;
}

export interface ProjectProgress {
  progressPercent: number | null;
  source: 'JOURNAL' | 'MILESTONES' | 'NONE';
  milestones: MilestonesSummary;
  schedule: { elapsedPercent: number | null; daysLeft: number | null; overdue: boolean };
  budgetPercent: number | null;
  lastJournalAt: string | null;
  insights: Insight[];
}

const ACTIVE_STATUSES = new Set(['APPROVED', 'IN_PROGRESS']);

export function computeProjectProgress(input: ProgressInput): ProjectProgress {
  const t = input.thresholds ?? DEFAULT_INSIGHT_THRESHOLDS;
  const milestones = summarizeMilestones(input.milestones, input.now);

  // Avancement : dernier % saisi dans le journal, à défaut part des jalons atteints. Un projet terminé = 100.
  let progressPercent: number | null = null;
  let source: ProjectProgress['source'] = 'NONE';
  if (input.journalPercent !== null) {
    progressPercent = input.journalPercent;
    source = 'JOURNAL';
  } else if (milestones.percent !== null) {
    progressPercent = milestones.percent;
    source = 'MILESTONES';
  }
  if (input.status === 'COMPLETED') progressPercent = 100;

  // Calendrier
  let elapsedPercent: number | null = null;
  let daysLeft: number | null = null;
  let overdue = false;
  const DAY = 86_400_000;
  if (input.startDate && input.endDate && input.endDate.getTime() > input.startDate.getTime()) {
    const span = input.endDate.getTime() - input.startDate.getTime();
    const elapsed = input.now.getTime() - input.startDate.getTime();
    elapsedPercent = Math.max(0, Math.min(100, Math.round((elapsed / span) * 100)));
  }
  if (input.endDate) {
    daysLeft = Math.ceil((input.endDate.getTime() - input.now.getTime()) / DAY);
    overdue = daysLeft < 0 && input.status !== 'COMPLETED' && input.status !== 'ARCHIVED' && input.status !== 'CANCELLED';
  }

  const insights: Insight[] = [];
  const running = ACTIVE_STATUSES.has(input.status);

  if (running && overdue && (progressPercent === null || progressPercent < 100)) {
    insights.push({
      code: 'PAST_END_DATE',
      level: 'ALERT',
      message: `La date de fin est dépassée de ${Math.abs(daysLeft as number)} jour(s) alors que le projet n'est pas terminé.`,
    });
  }
  if (running && progressPercent !== null && elapsedPercent !== null && !overdue && elapsedPercent - progressPercent >= t.scheduleBehindPoints) {
    insights.push({
      code: 'SCHEDULE_BEHIND',
      level: 'WARN',
      message: `Retard probable : ${elapsedPercent} % du temps écoulé pour ${progressPercent} % d'avancement.`,
    });
  }
  if (running && progressPercent !== null && input.budgetPercent !== null && input.budgetPercent - progressPercent >= t.budgetAheadPoints) {
    insights.push({
      code: 'BUDGET_AHEAD_OF_PROGRESS',
      level: input.budgetPercent >= 100 ? 'ALERT' : 'WARN',
      message: `Le budget est consommé à ${input.budgetPercent} % pour ${progressPercent} % d'avancement.`,
    });
  }
  if (milestones.late > 0 && running) {
    insights.push({
      code: 'MILESTONES_LATE',
      level: 'WARN',
      message: `${milestones.late} jalon(s) en retard.`,
    });
  }
  if (input.status === 'IN_PROGRESS') {
    const ref = input.lastJournalAt;
    const days = ref ? Math.floor((input.now.getTime() - ref.getTime()) / DAY) : null;
    if (days === null || days >= t.staleJournalDays) {
      insights.push({
        code: 'JOURNAL_STALE',
        level: 'INFO',
        message: ref ? `Aucune actualité publiée depuis ${days} jours.` : "Aucune actualité n'a encore été publiée.",
      });
    }
  }
  if (input.fundingCoveragePercent !== null && input.fundingCoveragePercent < 100 && running && input.fundingCoveragePercent < (progressPercent ?? 0)) {
    insights.push({
      code: 'FUNDING_GAP',
      level: 'WARN',
      message: `Les fonds reçus ne couvrent que ${input.fundingCoveragePercent} % du budget alors que le projet avance déjà à ${progressPercent} %.`,
    });
  }
  if (running && insights.length === 0 && progressPercent !== null) {
    insights.push({ code: 'ON_TRACK', level: 'INFO', message: 'Avancement, calendrier et budget sont cohérents.' });
  }

  return {
    progressPercent,
    source,
    milestones,
    schedule: { elapsedPercent, daysLeft, overdue },
    budgetPercent: input.budgetPercent,
    lastJournalAt: input.lastJournalAt ? input.lastJournalAt.toISOString() : null,
    insights,
  };
}
