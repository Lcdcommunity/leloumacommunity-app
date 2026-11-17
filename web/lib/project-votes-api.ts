// web/lib/project-votes-api.ts
//
// v1.1 — 🆕 AJOUT : condition « à jour de cotisation » (`rules.maxLateMonths`, `myEligibility`, `OpenVoteInput.maxLateMonths`).//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : client des routes du module backend `project-votes`
//   (vote des membres pour un projet « À valider par les membres »). Chaque route existe côté API
//   (préfixe /project-votes) : GET mine · GET admin · GET project/:projectId · POST project/:projectId/open ·
//   POST :sessionId/vote · POST :sessionId/close · POST :sessionId/cancel · POST :sessionId/apply.
//
import { http } from './http';

export type VoteChoice = 'YES' | 'NO' | 'ABSTAIN';
export type VoteStatus = 'DRAFT' | 'OPEN' | 'CLOSED' | 'CANCELLED' | 'PUBLISHED';
export type VoteOutcomeCode = 'APPROVED' | 'REJECTED' | 'TIE' | 'QUORUM_NOT_REACHED' | 'NO_VOTES';
export type ApplyTarget = 'APPROVED' | 'UNDER_REVIEW' | 'CANCELLED';

export interface VoteTally {
  electorate: number;
  voters: number;
  participationPercent: number;
  quorumPercent: number | null;
  quorumReached: boolean;
  // Absents quand le décompte est masqué aux membres (résultats après clôture).
  yes?: number;
  no?: number;
  abstain?: number;
  yesSharePercent?: number | null;
  approvalPercent?: number;
  outcome?: VoteOutcomeCode;
}

export interface ProjectVote {
  id: string;
  title: string;
  description: string | null;
  status: VoteStatus;
  startsAt: string | null;
  endsAt: string | null;
  closedAt: string | null;
  publishedAt: string | null;
  rules: {
    quorumPercent: number | null;
    approvalPercent: number;
    allowAbstain: boolean;
    /** Retard de cotisation toléré pour voter : null = aucune condition ; 0 = à jour ; n = n mois. */
    maxLateMonths: number | null;
    resultsVisibility: 'LIVE' | 'AFTER_CLOSE';
  };
  /** Membre uniquement : éligibilité (cotisations) AVANT le clic ; `reason` renseigné si inéligible. */
  myEligibility: { ok: boolean; lateMonths: number; max: number | null; reason: string | null } | null;
  hasVoted: boolean;
  project: {
    id: string;
    title: string;
    summary: string | null;
    status: string;
    currency: string | null;
    budget: number | null;
    locationText: string | null;
    startDate: string | null;
    endDate: string | null;
    coverUrl: string | null;
  } | null;
  resultsHidden: boolean;
  tally: VoteTally;
  outcome: { code: VoteOutcomeCode; label: string; suggestedTarget: 'APPROVED' | 'UNDER_REVIEW' } | null;
  canApply: boolean;
}

export interface OpenVoteInput {
  durationDays?: number;
  endsAt?: string;
  quorumPercent?: number | null;
  approvalPercent?: number;
  allowAbstain?: boolean;
  /** undefined = réglage de l'association ; null = aucune condition ; 0 = à jour ; n = retard toléré (mois). */
  maxLateMonths?: number | null;
  description?: string;
}

const P = '/project-votes';

export const projectVotesApi = {
  mine: () => http<ProjectVote[]>(`${P}/mine`),
  admin: (status?: VoteStatus) => http<ProjectVote[]>(`${P}/admin${status ? `?status=${status}` : ''}`),
  forProject: (projectId: string) => http<{ session: ProjectVote | null; canOpen: boolean }>(`${P}/project/${projectId}`),
  open: (projectId: string, body: OpenVoteInput) =>
    http<ProjectVote, OpenVoteInput>(`${P}/project/${projectId}/open`, { method: 'POST', body }),
  vote: (sessionId: string, choice: VoteChoice) =>
    http<{ ok: true; hasVoted: true }, { choice: VoteChoice }>(`${P}/${sessionId}/vote`, { method: 'POST', body: { choice } }),
  close: (sessionId: string) => http<ProjectVote>(`${P}/${sessionId}/close`, { method: 'POST' }),
  cancel: (sessionId: string) => http<{ ok: true }>(`${P}/${sessionId}/cancel`, { method: 'POST' }),
  apply: (sessionId: string, body: { target?: ApplyTarget; comment?: string }) =>
    http<{ ok: true; target: ApplyTarget; outcome: VoteOutcomeCode; projectId: string }, { target?: ApplyTarget; comment?: string }>(
      `${P}/${sessionId}/apply`,
      { method: 'POST', body },
    ),
};
