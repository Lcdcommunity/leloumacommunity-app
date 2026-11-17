// backend/src/modules/project-finance/projects-policy.ts
//
// v1.1 — 🔥 CORRIGÉ (enrichissement des projets) : `assertProjectDeletable` refuse aussi la suppression d'un projet qui
//   porte des financements (`project_fundings`, suppression en CASCADE = perte de données) → archiver.
//
// v1.0 — 🆕 NOUVEAU (audit des projets) : règles métier PURES et réutilisables pour les projets, regroupées en
//   un seul endroit (avant : recopiées / absentes dans 3 services).
//     • cycle de vie : statuts autorisés, transitions (`assertProjectTransition`), libellés ;
//     • normalisation des anciens alias envoyés par les formulaires (DRAFT, PENDING_APPROVAL, SUSPENDED) ;
//     • montants : `moneyPatch` (undefined = inchangé, ''/null = effacer, 0 accepté — avant, 0 était ignoré) ;
//     • devise d'un projet = celle de l'antenne (sinon de l'association), jamais « EUR » par défaut ;
//     • garde-fou de suppression : un projet qui porte des fiches de suivi, des votes, des écritures de
//       comptabilité, des dépenses rattachées ou un journal ne se supprime pas (CASCADE = perte de données) → archiver ;
//     • calcul du budget : prévu / réalisé / engagé / reste / taux (`computeProjectFinance`).
//   Aucune dépendance Nest hors exceptions HTTP : testable seul.
//
import { BadRequestException, ConflictException } from '@nestjs/common';
import { CurrencyCode, Prisma, ProjectStatus } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';

/* ───────────────────────── Statuts ───────────────────────── */

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  PROPOSED: 'Brouillon',
  UNDER_REVIEW: 'À valider',
  MEMBER_APPROVAL_PENDING: 'Vote des membres',
  APPROVED: 'Approuvé',
  IN_PROGRESS: 'En cours',
  ON_HOLD: 'Suspendu',
  COMPLETED: 'Terminé',
  CANCELLED: 'Annulé',
  ARCHIVED: 'Archivé',
};

/**
 * Transitions autorisées. Un projet non validé ne démarre ni ne se termine ; un projet terminé / annulé ne se
 * « rouvre » que vers un état clair ; un projet archivé est figé.
 */
export const PROJECT_TRANSITIONS: Record<ProjectStatus, ProjectStatus[]> = {
  PROPOSED: ['UNDER_REVIEW', 'MEMBER_APPROVAL_PENDING', 'APPROVED', 'CANCELLED'],
  UNDER_REVIEW: ['PROPOSED', 'MEMBER_APPROVAL_PENDING', 'APPROVED', 'CANCELLED'],
  MEMBER_APPROVAL_PENDING: ['UNDER_REVIEW', 'APPROVED', 'CANCELLED'],
  APPROVED: ['IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['APPROVED', 'ON_HOLD', 'COMPLETED', 'CANCELLED'],
  ON_HOLD: ['APPROVED', 'IN_PROGRESS', 'CANCELLED'],
  COMPLETED: ['IN_PROGRESS', 'ARCHIVED'],
  CANCELLED: ['PROPOSED', 'ARCHIVED'],
  ARCHIVED: [],
};

/** Anciens alias envoyés par certains formulaires → statut réel de la base. */
export function normalizeProjectStatus(raw: unknown): ProjectStatus | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  let s = String(raw);
  if (s === 'DRAFT') s = 'PROPOSED';
  if (s === 'PENDING_APPROVAL') s = 'UNDER_REVIEW';
  if (s === 'SUSPENDED') s = 'ON_HOLD';
  if (!(Object.keys(PROJECT_STATUS_LABELS) as string[]).includes(s)) {
    throw new BadRequestException('Statut de projet invalide.');
  }
  return s as ProjectStatus;
}

/** Refuse (409) une transition interdite. `from === to` est toujours accepté (aucun changement). */
export function assertProjectTransition(from: ProjectStatus, to: ProjectStatus | undefined): void {
  if (!to || to === from) return;
  if (!PROJECT_TRANSITIONS[from].includes(to)) {
    throw new ConflictException(
      `Passage impossible de « ${PROJECT_STATUS_LABELS[from]} » à « ${PROJECT_STATUS_LABELS[to]} ».`,
    );
  }
}

/** `archivedAt` à écrire pour un changement de statut (undefined = ne pas toucher). */
export function archivedAtFor(to: ProjectStatus | undefined, from: ProjectStatus): Date | undefined {
  return to === ProjectStatus.ARCHIVED && from !== ProjectStatus.ARCHIVED ? new Date() : undefined;
}

/* ───────────────────────── Montants / dates ───────────────────────── */

/**
 * undefined → champ absent (inchangé) ; null ou '' → effacer ; nombre / texte numérique → Decimal(2).
 * Refuse négatif, NaN et ≥ 1e12 (400 au lieu d'une erreur Prisma 500). 0 est accepté.
 */
export function moneyPatch(value: unknown, label: string): Prisma.Decimal | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const n = typeof value === 'string' ? Number(value.replace(/\s/g, '').replace(',', '.')) : Number(value);
  if (!Number.isFinite(n) || n < 0 || n >= 1e12) throw new BadRequestException(`${label} : montant invalide.`);
  return new Prisma.Decimal(n.toFixed(2));
}

/** undefined → inchangé ; null / '' → effacer ; sinon date valide. */
export function datePatch(value: unknown, label: string): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`${label} : date invalide.`);
  return d;
}

/* ───────────────────────── Devise ───────────────────────── */

/** Devise d'un projet : valeur explicite valide, sinon celle de l'antenne, sinon de l'association. */
export async function resolveProjectCurrency(
  prisma: PrismaService,
  associationId: string,
  antennaId?: string | null,
  explicit?: unknown,
): Promise<CurrencyCode> {
  if (typeof explicit === 'string' && (Object.values(CurrencyCode) as string[]).includes(explicit)) {
    return explicit as CurrencyCode;
  }
  if (antennaId) {
    const antenna = await prisma.antenna.findFirst({
      where: { id: antennaId, associationId },
      select: { defaultCurrency: true },
    });
    if (antenna?.defaultCurrency) return antenna.defaultCurrency;
  }
  const assoc = await prisma.association.findUnique({ where: { id: associationId }, select: { defaultCurrency: true } });
  return assoc?.defaultCurrency ?? CurrencyCode.EUR;
}

/* ───────────────────────── Suppression ───────────────────────── */

/**
 * Un projet ne se supprime que s'il est « vide ». Sinon 409 : l'archivage conserve l'historique
 * (fiches de suivi, votes, écritures, dépenses rattachées, journal d'avancement).
 */
export async function assertProjectDeletable(prisma: PrismaService, projectId: string): Promise<void> {
  const [followUp, votes, ledger, expenses, updates, fundings] = await Promise.all([
    prisma.projectFollowUp.count({ where: { projectId } }),
    prisma.voteSession.count({ where: { projectId } }),
    prisma.ledgerEntry.count({ where: { projectId } }),
    prisma.expense.count({ where: { projectId } }),
    prisma.projectUpdate.count({ where: { projectId } }),
    prisma.projectFunding.count({ where: { projectId } }),
  ]);
  const parts: string[] = [];
  if (followUp) parts.push('une fiche de suivi');
  if (votes) parts.push(`${votes} vote(s)`);
  if (ledger) parts.push(`${ledger} écriture(s) comptable(s)`);
  if (expenses) parts.push(`${expenses} dépense(s) rattachée(s)`);
  if (updates) parts.push(`${updates} actualité(s)`);
  if (fundings) parts.push(`${fundings} financement(s)`);
  if (parts.length) {
    throw new ConflictException(
      `Suppression impossible : ce projet contient ${parts.join(', ')}. Archivez-le plutôt (statut « Archivé »).`,
    );
  }
}

/* ───────────────────────── Finances ───────────────────────── */

export type FinanceHealth = 'NO_BUDGET' | 'OK' | 'WATCH' | 'OVER';

export interface ProjectFinance {
  projectId: string;
  currency: string;
  /** Budget prévu. */
  planned: number | null;
  /** Budget réalisé : dépenses VALIDÉES rattachées ; à défaut, le montant « dépensé » saisi à la main. */
  realised: number;
  realisedSource: 'EXPENSES' | 'MANUAL' | 'NONE';
  /** Montant « dépensé » saisi à la main dans la fiche projet (historique). */
  manualSpent: number | null;
  /** Dépenses rattachées en attente de validation. */
  engaged: number;
  /** Fonds collectés pour le projet (saisi). */
  raised: number | null;
  /** Prévu − réalisé (peut être négatif). */
  remaining: number | null;
  /** réalisé / prévu × 100, non plafonné. */
  executionRate: number | null;
  /** (réalisé + engagé) / prévu × 100. */
  commitmentRate: number | null;
  overrunAmount: number;
  health: FinanceHealth;
  linkedCount: number;
  validatedCount: number;
  pendingCount: number;
  /** Dépenses rattachées dans une autre devise : non additionnées. */
  foreignCurrencyCount: number;
}

export interface FinanceInput {
  projectId: string;
  currency: string | null;
  planned: Prisma.Decimal | number | null;
  manualSpent: Prisma.Decimal | number | null;
  raised: Prisma.Decimal | number | null;
  /** Lignes agrégées (par statut et devise) des dépenses rattachées. */
  expenseRows: Array<{ status: string; currency: string; total: Prisma.Decimal | number; count: number }>;
}

const num = (v: Prisma.Decimal | number | null | undefined): number | null =>
  v === null || v === undefined ? null : Number(v);

const round2 = (n: number) => Math.round(n * 100) / 100;

export function computeProjectFinance(input: FinanceInput): ProjectFinance {
  const currency = input.currency ?? 'EUR';
  let validated = 0;
  let pending = 0;
  let validatedCount = 0;
  let pendingCount = 0;
  let foreign = 0;
  for (const r of input.expenseRows) {
    if (r.currency !== currency) {
      if (r.status === 'VALIDATED' || r.status === 'PENDING_VALIDATION') foreign += r.count;
      continue;
    }
    if (r.status === 'VALIDATED') { validated += Number(r.total); validatedCount += r.count; }
    else if (r.status === 'PENDING_VALIDATION') { pending += Number(r.total); pendingCount += r.count; }
  }

  const planned = num(input.planned);
  const manualSpent = num(input.manualSpent);
  let realised = 0;
  let realisedSource: ProjectFinance['realisedSource'] = 'NONE';
  if (validatedCount > 0) { realised = validated; realisedSource = 'EXPENSES'; }
  else if (manualSpent !== null) { realised = manualSpent; realisedSource = 'MANUAL'; }
  realised = round2(realised);
  const engaged = round2(pending);

  const remaining = planned === null ? null : round2(planned - realised);
  const executionRate = planned && planned > 0 ? round2((realised / planned) * 100) : null;
  const commitmentRate = planned && planned > 0 ? round2(((realised + engaged) / planned) * 100) : null;
  const overrunAmount = planned !== null && realised > planned ? round2(realised - planned) : 0;

  let health: FinanceHealth = 'NO_BUDGET';
  if (planned && planned > 0) {
    if (realised > planned) health = 'OVER';
    else if ((commitmentRate ?? 0) >= 80) health = 'WATCH';
    else health = 'OK';
  }

  return {
    projectId: input.projectId,
    currency,
    planned,
    realised,
    realisedSource,
    manualSpent,
    engaged,
    raised: num(input.raised),
    remaining,
    executionRate,
    commitmentRate,
    overrunAmount,
    health,
    linkedCount: validatedCount + pendingCount,
    validatedCount,
    pendingCount,
    foreignCurrencyCount: foreign,
  };
}
