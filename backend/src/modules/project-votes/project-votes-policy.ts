// backend/src/modules/project-votes/project-votes-policy.ts
//
// v1.1 — 🆕 AJOUT : condition « à jour de cotisation » (`maxLateMonths`, null = aucune, 0 = à jour, n = retard toléré en mois),
//   réglable par association (`projects.memberVote.maxLateMonths`) et à l'ouverture de chaque vote.
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : règles PURES (testables) du VOTE DES MEMBRES sur un projet en
//   statut MEMBER_APPROVAL_PENDING : réglages, dépouillement (participation, quorum, taux d'approbation) et
//   issue suggérée. Rien n'est figé dans le code : les réglages viennent de `AssociationSetting`
//   clé `projects.memberVote` = {"durationDays":7,"quorumPercent":null,"approvalPercent":50,
//   "allowAbstain":true,"resultsVisibility":"LIVE"} et chaque vote peut les surcharger à l'ouverture.
//
import { BadRequestException } from '@nestjs/common';

export interface VoteSettings {
  durationDays: number;
  /** null = aucun quorum. */
  quorumPercent: number | null;
  /** % de « pour » parmi les suffrages exprimés (pour + contre) requis pour approuver. */
  approvalPercent: number;
  allowAbstain: boolean;
  /** Retard de cotisation toléré pour voter : null = aucune condition ; 0 = à jour ; n = n mois. */
  maxLateMonths: number | null;
  /** LIVE : les membres voient le résultat en cours ; AFTER_CLOSE : seulement une fois le vote clos. */
  resultsVisibility: 'LIVE' | 'AFTER_CLOSE';
}

export const DEFAULT_VOTE_SETTINGS: VoteSettings = {
  durationDays: 7,
  quorumPercent: null,
  approvalPercent: 50,
  allowAbstain: true,
  maxLateMonths: null,
  resultsVisibility: 'LIVE',
};

export const MAX_LATE_MONTHS_LIMIT = 24;

/** Valide un retard toléré : null / '' = aucune condition ; sinon un entier 0..24. `undefined` = non fourni. */
export function parseMaxLateMonths(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > MAX_LATE_MONTHS_LIMIT) {
    throw new BadRequestException(`Le retard de cotisation toléré doit être un entier compris entre 0 et ${MAX_LATE_MONTHS_LIMIT} mois.`);
  }
  return n;
}

export const MAX_DURATION_DAYS = 90;

const inRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

/** Fusionne la valeur stockée (JSON libre) avec les défauts ; toute valeur invalide est ignorée. */
export function resolveVoteSettings(raw: unknown): VoteSettings {
  const out: VoteSettings = { ...DEFAULT_VOTE_SETTINGS };
  if (raw && typeof raw === 'object') {
    const r = raw as Record<string, unknown>;
    if (inRange(r.durationDays, 1, MAX_DURATION_DAYS)) out.durationDays = Math.round(r.durationDays);
    if (r.quorumPercent === null) out.quorumPercent = null;
    else if (inRange(r.quorumPercent, 1, 100)) out.quorumPercent = r.quorumPercent;
    if (inRange(r.approvalPercent, 1, 100)) out.approvalPercent = r.approvalPercent;
    if (typeof r.allowAbstain === 'boolean') out.allowAbstain = r.allowAbstain;
    if (r.maxLateMonths === null) out.maxLateMonths = null;
    else if (typeof r.maxLateMonths === 'number' && Number.isInteger(r.maxLateMonths) && r.maxLateMonths >= 0 && r.maxLateMonths <= MAX_LATE_MONTHS_LIMIT) out.maxLateMonths = r.maxLateMonths;
    if (r.resultsVisibility === 'LIVE' || r.resultsVisibility === 'AFTER_CLOSE') out.resultsVisibility = r.resultsVisibility;
  }
  return out;
}

export interface OpenRules {
  endsAt: Date;
  quorumPercent: number | null;
  approvalPercent: number;
  allowAbstain: boolean;
  maxLateMonths: number | null;
  description: string | null;
}

/** Valide les règles saisies à l'ouverture ; ce qui n'est pas fourni vient des réglages de l'association. */
export function parseOpenRules(body: Record<string, unknown>, defaults: VoteSettings, now: Date): OpenRules {
  let endsAt: Date;
  if (body.endsAt !== undefined && body.endsAt !== null && body.endsAt !== '') {
    endsAt = new Date(String(body.endsAt));
    if (Number.isNaN(endsAt.getTime())) throw new BadRequestException('Date de fin invalide.');
  } else {
    const days = body.durationDays !== undefined ? Number(body.durationDays) : defaults.durationDays;
    if (!Number.isFinite(days) || days < 1 || days > MAX_DURATION_DAYS) {
      throw new BadRequestException(`La durée doit être comprise entre 1 et ${MAX_DURATION_DAYS} jours.`);
    }
    endsAt = new Date(now.getTime() + Math.round(days) * 86_400_000);
  }
  if (endsAt.getTime() < now.getTime() + 60 * 60 * 1000) {
    throw new BadRequestException('Le vote doit durer au moins une heure.');
  }
  if (endsAt.getTime() > now.getTime() + MAX_DURATION_DAYS * 86_400_000) {
    throw new BadRequestException(`Le vote ne peut pas dépasser ${MAX_DURATION_DAYS} jours.`);
  }

  let quorumPercent = defaults.quorumPercent;
  if (body.quorumPercent !== undefined) {
    if (body.quorumPercent === null || body.quorumPercent === '') quorumPercent = null;
    else {
      const q = Number(body.quorumPercent);
      if (!Number.isFinite(q) || q < 1 || q > 100) throw new BadRequestException('Le quorum doit être compris entre 1 et 100 %.');
      quorumPercent = q;
    }
  }
  let approvalPercent = defaults.approvalPercent;
  if (body.approvalPercent !== undefined) {
    const a = Number(body.approvalPercent);
    if (!Number.isFinite(a) || a < 1 || a > 100) throw new BadRequestException("Le seuil d'approbation doit être compris entre 1 et 100 %.");
    approvalPercent = a;
  }
  const allowAbstain = body.allowAbstain === undefined ? defaults.allowAbstain : body.allowAbstain === true;
  const late = parseMaxLateMonths(body.maxLateMonths);
  const maxLateMonths = late === undefined ? defaults.maxLateMonths : late;
  const description =
    typeof body.description === 'string' && body.description.trim() ? body.description.trim().slice(0, 1000) : null;
  return { endsAt, quorumPercent, approvalPercent, allowAbstain, maxLateMonths, description };
}

/* ───────────────────────── Dépouillement ───────────────────────── */

export type VoteOutcome = 'APPROVED' | 'REJECTED' | 'TIE' | 'QUORUM_NOT_REACHED' | 'NO_VOTES';

export const VOTE_OUTCOME_LABELS: Record<VoteOutcome, string> = {
  APPROVED: 'Approuvé',
  REJECTED: 'Rejeté',
  TIE: 'Égalité',
  QUORUM_NOT_REACHED: 'Quorum non atteint',
  NO_VOTES: 'Aucun suffrage exprimé',
};

export interface TallyInput {
  yes: number;
  no: number;
  abstain: number;
  /** Nombre d'électeurs inscrits. */
  electorate: number;
  quorumPercent: number | null;
  approvalPercent: number;
}

export interface Tally {
  yes: number;
  no: number;
  abstain: number;
  /** Votants (pour + contre + abstentions). */
  voters: number;
  electorate: number;
  participationPercent: number;
  quorumPercent: number | null;
  quorumReached: boolean;
  /** Part de « pour » parmi les suffrages exprimés (pour + contre). null s'il n'y en a pas. */
  yesSharePercent: number | null;
  approvalPercent: number;
  outcome: VoteOutcome;
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);

export function computeTally(i: TallyInput): Tally {
  const voters = i.yes + i.no + i.abstain;
  const expressed = i.yes + i.no;
  const participationPercent = pct(voters, i.electorate);
  const quorumReached = i.quorumPercent === null || participationPercent >= i.quorumPercent;
  const yesSharePercent = expressed > 0 ? pct(i.yes, expressed) : null;

  let outcome: VoteOutcome;
  if (voters === 0 || expressed === 0) outcome = 'NO_VOTES';
  else if (!quorumReached) outcome = 'QUORUM_NOT_REACHED';
  else if (i.yes === i.no) outcome = 'TIE';
  else outcome = (yesSharePercent as number) >= i.approvalPercent ? 'APPROVED' : 'REJECTED';

  return {
    yes: i.yes,
    no: i.no,
    abstain: i.abstain,
    voters,
    electorate: i.electorate,
    participationPercent,
    quorumPercent: i.quorumPercent,
    quorumReached,
    yesSharePercent,
    approvalPercent: i.approvalPercent,
    outcome,
  };
}

/** Statut proposé au bureau selon l'issue : approuvé → APPROVED ; sinon retour à l'examen du bureau. */
export function suggestedTarget(outcome: VoteOutcome): 'APPROVED' | 'UNDER_REVIEW' {
  return outcome === 'APPROVED' ? 'APPROVED' : 'UNDER_REVIEW';
}

export const APPLY_TARGETS = ['APPROVED', 'UNDER_REVIEW', 'CANCELLED'] as const;
export type ApplyTarget = (typeof APPLY_TARGETS)[number];

/**
 * Valide la décision du bureau. Approuver malgré une issue défavorable, ou rejeter malgré une issue favorable,
 * exige un commentaire motivé (≥ 10 caractères) : la décision reste celle du bureau, mais elle est justifiée.
 */
export function resolveApplyTarget(outcome: VoteOutcome, rawTarget: unknown, comment: string | null): ApplyTarget {
  const target = rawTarget === undefined || rawTarget === null || rawTarget === '' ? suggestedTarget(outcome) : rawTarget;
  if (typeof target !== 'string' || !(APPLY_TARGETS as readonly string[]).includes(target)) {
    throw new BadRequestException('Décision invalide : APPROVED, UNDER_REVIEW ou CANCELLED.');
  }
  const against =
    (target === 'APPROVED' && outcome !== 'APPROVED') || (outcome === 'APPROVED' && target !== 'APPROVED');
  if (against && (!comment || comment.length < 10)) {
    throw new BadRequestException(
      'Cette décision va à l’encontre du résultat du vote : précisez le motif (10 caractères minimum).',
    );
  }
  return target as ApplyTarget;
}
