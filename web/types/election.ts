// web/types/election.ts
//
// v1.2 — (vote anonyme) : règles du scrutin (`blankVoteEnabled`, `quorumPercent`, `maxLateMonths`), droit de
//   vote de l'appelant (`canVote`, `ineligibleReason`) et résultats enrichis (suffrages exprimés, blancs,
//   participation, quorum, rang, candidat en tête, égalité). Aucun champ ne concerne un votant.
//
// v1.1 — (audit du scrutin) : `votedPositionIds` (postes déjà votés par l'appelant, renvoyés par
//   GET /elections/active) et `ClosedElection` (GET /elections/closed).

export type ElectionStatus = 'DRAFT' | 'OPEN' | 'CLOSED' | 'ARCHIVED';

export interface ElectionCandidate {
  id: string;
  positionId: string;
  userId: string;
  bio?: string | null;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    professionalStatus?: string | null;
    city?: string | null;
    country?: string | null;
    profilePhotoUrl?: string | null;
  };
}

export interface ElectionPosition {
  id: string;
  electionId: string;
  title: string;
  order: number;
  candidates: ElectionCandidate[];
}

export interface Election {
  id: string;
  title: string;
  description?: string | null;
  status: ElectionStatus;
  startsAt?: string | null;
  endsAt?: string | null;
  positions: ElectionPosition[];
  /** Postes où l'utilisateur connecté a déjà voté (sans dire pour qui). */
  votedPositionIds?: string[];
  /** Règles du scrutin. */
  blankVoteEnabled?: boolean;
  quorumPercent?: number | null;
  maxLateMonths?: number | null;
  /** Droit de vote de l'utilisateur connecté (condition de cotisation éventuelle). */
  canVote?: boolean;
  ineligibleReason?: string | null;
}

export interface ClosedElection {
  id: string;
  title: string;
  description?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  status: ElectionStatus;
}

export interface CandidateResult {
  candidateId: string;
  name: string;
  email?: string | null;
  originSubPrefecture?: string | null;
  photoUrl?: string | null;
  votes: number;
  /** % des suffrages exprimés (hors blancs). */
  percentage: number;
  rank?: number;
  isLeader?: boolean;
}

export interface PositionResult {
  id: string;
  title: string;
  electionStatus?: ElectionStatus;
  /** Bulletins déposés (exprimés + blancs). */
  totalVotes: number;
  validVotes?: number;
  blankVotes?: number;
  blankVoteEnabled?: boolean;
  participation?: { voted: number; electorate: number; percentage: number };
  quorum?: { requiredPercent: number | null; reached: boolean | null };
  leaderCandidateId?: string | null;
  tie?: boolean;
  results: CandidateResult[];
}
