// backend/src/modules/elections/elections-policy.ts
//
// v1.0 — 🆕 NOUVEAU (audit du scrutin) : règles métier des élections regroupées dans un fichier pur et
//   testable, utilisé par ElectionsService (membres) et SuperAdminElectionsService (administration).
//
//   • Transitions de statut autorisées : DRAFT → OPEN | ARCHIVED ; OPEN → CLOSED ; CLOSED → ARCHIVED.
//     Avant : n'importe quel statut vers n'importe quel autre. Conséquence grave : OPEN → DRAFT rendait
//     de nouveau modifiables les postes/candidats d'un scrutin en cours, et supprimer un candidat ou un
//     poste efface en CASCADE les votes déjà exprimés (ElectionVote.onDelete = Cascade).
//   • Clôture automatique : un scrutin OPEN dont `endsAt` est dépassé passe en CLOSED (écriture idempotente
//     `updateMany`, sans cron). Avant : il restait « OPEN » indéfiniment ; les membres voyaient encore le
//     bureau de vote ouvert alors que tout vote était refusé.
//   • Visibilité des résultats pour les membres, réglable par association sans redéploiement :
//     AssociationSetting clé `elections.resultsVisibility` = {"mode":"AFTER_ANNOUNCE"} (défaut : masqués jusqu'à
//     l'annonce officielle), {"mode":"LIVE"} (en direct)
//     ou {"mode":"AFTER_CLOSE"} (résultats masqués aux membres tant que le scrutin est ouvert).
//
// v1.1 — validateElectionRules() : bornes du quorum (0–100 %) et du retard de cotisation toléré (0–60 mois).
//
import { ElectionStatus, UserRole } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';

export const ELECTION_TRANSITIONS: Record<ElectionStatus, ElectionStatus[]> = {
  [ElectionStatus.DRAFT]: [ElectionStatus.OPEN, ElectionStatus.ARCHIVED],
  [ElectionStatus.OPEN]: [ElectionStatus.CLOSED],
  [ElectionStatus.CLOSED]: [ElectionStatus.ARCHIVED],
  [ElectionStatus.ARCHIVED]: [],
};

export function isTransitionAllowed(from: ElectionStatus, to: ElectionStatus): boolean {
  return (ELECTION_TRANSITIONS[from] ?? []).includes(to);
}

/** Libellé lisible d'un statut (messages d'erreur). */
export function statusLabel(s: ElectionStatus): string {
  switch (s) {
    case ElectionStatus.DRAFT:
      return 'Brouillon';
    case ElectionStatus.OPEN:
      return 'Ouverte';
    case ElectionStatus.CLOSED:
      return 'Clôturée';
    case ElectionStatus.ARCHIVED:
      return 'Archivée';
    default:
      return String(s);
  }
}

/**
 * Clôture les scrutins OPEN dont la date de fin est dépassée. Idempotent et peu coûteux
 * (une seule requête indexable par association) : appelé à chaque lecture utile.
 * Ne lève jamais : un échec ne doit pas empêcher la lecture.
 */
export async function closeExpiredElections(
  prisma: PrismaService,
  associationId?: string,
  now: Date = new Date(),
): Promise<number> {
  try {
    const res = await prisma.election.updateMany({
      where: {
        status: ElectionStatus.OPEN,
        endsAt: { lt: now },
        ...(associationId ? { associationId } : {}),
      },
      data: { status: ElectionStatus.CLOSED },
    });
    return res.count;
  } catch {
    return 0;
  }
}

export type ResultsVisibilityMode = 'LIVE' | 'AFTER_CLOSE' | 'AFTER_ANNOUNCE';

/** Lit le réglage de visibilité des résultats (défaut : masqués jusqu'à l'annonce officielle). */
export async function getResultsVisibility(
  prisma: PrismaService,
  associationId: string,
): Promise<ResultsVisibilityMode> {
  try {
    const row = await prisma.associationSetting.findUnique({
      where: { associationId_key: { associationId, key: 'elections.resultsVisibility' } },
      select: { value: true },
    });
    const v = row?.value as { mode?: unknown } | null | undefined;
    if (v && typeof v === 'object' && (v.mode === 'LIVE' || v.mode === 'AFTER_CLOSE')) return v.mode;
  } catch {
    // réglage illisible : défaut
  }
  return 'AFTER_ANNOUNCE';
}

export type ResultsViewer = 'BUREAU' | 'ANTENNA' | 'MEMBER';

export function resultsViewer(role: UserRole | undefined): ResultsViewer {
  if (role === UserRole.SUPER_ADMIN || role === UserRole.SYSTEM_ADMIN) return 'BUREAU';
  return role === UserRole.ANTENNA_ADMIN ? 'ANTENNA' : 'MEMBER';
}

/**
 * Les résultats de ce scrutin sont-ils masqués à ce lecteur ?
 * Le super admin les voit toujours ; « jusqu'à l'annonce » vaut aussi pour les admins d'antenne.
 */
export function resultsHiddenFor(
  election: { status: ElectionStatus; resultsAnnouncedAt: Date | null; announcementRequired: boolean },
  mode: ResultsVisibilityMode,
  viewer: ResultsViewer,
): boolean {
  if (viewer === 'BUREAU' || election.status === ElectionStatus.DRAFT) return false;
  const open = election.status === ElectionStatus.OPEN;
  if (mode === 'AFTER_ANNOUNCE') return open || (election.announcementRequired && !election.resultsAnnouncedAt);
  return viewer === 'MEMBER' && mode === 'AFTER_CLOSE' && open;
}

/** Valide un couple de dates ; renvoie un message d'erreur ou null. */
export function validateElectionDates(startsAt?: Date | null, endsAt?: Date | null): string | null {
  if (startsAt && Number.isNaN(startsAt.getTime())) return 'La date de début est invalide.';
  if (endsAt && Number.isNaN(endsAt.getTime())) return 'La date de fin est invalide.';
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
    return 'La date de fin doit être postérieure à la date de début.';
  }
  return null;
}

/** Valide les règles d'un scrutin ; renvoie un message d'erreur ou null. */
export function validateElectionRules(rules: {
  quorumPercent?: number | null;
  maxLateMonths?: number | null;
}): string | null {
  const q = rules.quorumPercent;
  if (q !== undefined && q !== null && (!Number.isInteger(q) || q < 0 || q > 100)) {
    return 'Le quorum doit être un entier entre 0 et 100 (%).';
  }
  const m = rules.maxLateMonths;
  if (m !== undefined && m !== null && (!Number.isInteger(m) || m < 0 || m > 60)) {
    return 'Le retard de cotisation toléré doit être un entier entre 0 et 60 (mois).';
  }
  return null;
}
