// backend/src/modules/candidacies/candidacy-policy.ts
//
// v1.0 — 🆕 Règles PURES des candidatures aux élections.
//
//   • Le super admin ouvre les candidatures (bouton) et fixe une date limite ; elles se ferment à cette date.
//   • Candidater demande d'être « inscrit sur la liste électorale » : à jour de cotisation (ou dans la tolérance
//     réglée sur le scrutin).
//   • Une candidature par membre et par scrutin ; elle n'apparaît au vote qu'après validation.
//
import { ElectionStatus } from '@prisma/client';

/** Retard toléré pour figurer sur la liste électorale et candidater : celui du scrutin, sinon à jour (0). */
export function candidacyMaxLate(maxLateMonths: number | null | undefined): number {
  return maxLateMonths ?? 0;
}

export function candidaciesAreOpen(
  election: { status: ElectionStatus; candidaciesOpen: boolean; candidaciesEndAt: Date | null },
  now: Date = new Date(),
): boolean {
  return (
    election.status === ElectionStatus.DRAFT &&
    election.candidaciesOpen &&
    !!election.candidaciesEndAt &&
    election.candidaciesEndAt.getTime() > now.getTime()
  );
}

/** Contrôle la date limite saisie ; renvoie un message d'erreur ou null. */
export function validateDeadline(endsAt: Date | null, voteStartsAt: Date | null, now: Date = new Date()): string | null {
  if (!endsAt || Number.isNaN(endsAt.getTime())) return 'Indiquez la date limite des candidatures.';
  if (endsAt.getTime() <= now.getTime()) return 'La date limite des candidatures doit être dans le futur.';
  if (voteStartsAt && endsAt.getTime() > voteStartsAt.getTime()) {
    return 'La date limite des candidatures doit précéder le début du vote.';
  }
  return null;
}

export interface TalliedCandidate {
  candidateId: string;
  votes: number;
  percentage: number;
}

export interface Winner {
  candidateId: string;
  userId: string;
  name: string;
  photoUrl: string | null;
  votes: number;
  percentage: number;
}

export interface AnnouncedPosition {
  positionId: string;
  title: string;
  winner: Winner | null;
  /** Égalité non départagée : noms des ex æquo. */
  tied: string[];
}

/** Ex æquo en tête (au moins une voix). Un seul = vainqueur, aucun = pas de suffrage. */
export function leaders<T extends TalliedCandidate>(results: T[]): T[] {
  const top = results.reduce((max, r) => Math.max(max, r.votes), 0);
  return top > 0 ? results.filter((r) => r.votes === top) : [];
}
