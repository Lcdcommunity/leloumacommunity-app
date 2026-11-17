// web/lib/project-life-api.ts
//
// v1.1 — 🆕 AJOUT : comptabilisation optionnelle d'un fonds reçu dans la caisse (`postToLedger`, `ledgerPosted`, réglages
//   `ledger` renvoyés avec la liste des financements). `receiveFunding(id, opts)` accepte `{ receivedAt, postToLedger }`.
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : client des routes du module backend `project-life`
//   (journal d'avancement, jalons, financeurs / fonds collectés, avancement & alertes).
//   Chaque route existe côté API (préfixe /project-life) :
//   GET progress?ids= · GET :id/overview · GET|POST :id/journal · PATCH|DELETE journal/:updateId ·
//   GET|POST :id/milestones · PATCH|DELETE milestones/:id · POST milestones/:id/complete|reopen ·
//   GET|POST :id/fundings · PATCH|DELETE fundings/:id · POST fundings/:id/receive.
//
import { http } from './http';

export interface JournalPhoto { id: string; url: string | null; caption: string | null; mimeType: string; name: string }
export interface JournalEntry {
  id: string;
  projectId: string;
  title: string | null;
  body: string;
  progressPercent: number | null;
  published: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: { id: string; name: string };
  photos: JournalPhoto[];
}
export interface JournalInput {
  title?: string | null;
  body?: string;
  progressPercent?: number | null;
  published?: boolean;
  photoIds?: string[];
  notifyMembers?: boolean;
}

export type MilestoneState = 'DONE' | 'LATE' | 'UPCOMING' | 'UNDATED';
export interface Milestone {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  completedAt: string | null;
  sortOrder: number;
  state: MilestoneState;
}
export interface MilestoneInput { title?: string; description?: string | null; dueDate?: string | null; sortOrder?: number }

export type FunderType = 'MEMBERS' | 'ANTENNA' | 'PARTNER' | 'DONOR' | 'GRANT' | 'OTHER';
export type FundingStatus = 'PLEDGED' | 'RECEIVED';
export interface Funding {
  id: string;
  funderType: FunderType;
  funderName: string;
  amount: number;
  currency: string;
  status: FundingStatus;
  expectedAt: string | null;
  receivedAt: string | null;
  note: string | null;
  /** true = une écriture de caisse (DONATION_IN) existe pour ce fonds. */
  ledgerPosted: boolean;
  createdAt: string;
}
export interface FundingSummary {
  currency: string;
  received: number;
  pledged: number;
  count: number;
  gap: number | null;
  coveragePercent: number | null;
  coverageWithPledgesPercent: number | null;
  foreignCount: number;
}
export interface FundingLedgerInfo {
  enabled: boolean;
  defaultChecked: boolean;
  excludedTypes: FunderType[];
  /** L'utilisateur a le droit de comptabiliser (bureau ou admin chargé des cotisations de l'antenne). */
  canPost: boolean;
  hasAntenna: boolean;
}
export interface FundingList { summary: FundingSummary; canManage: boolean; ledger: FundingLedgerInfo | null; items: Funding[] }
export interface FundingInput {
  funderName?: string;
  funderType?: FunderType;
  amount?: number | string;
  status?: FundingStatus;
  expectedAt?: string | null;
  receivedAt?: string | null;
  note?: string | null;
  /** Création « reçu » ou modification : comptabiliser (true) / retirer de la caisse (false). */
  postToLedger?: boolean;
}

export interface Insight { code: string; level: 'INFO' | 'WARN' | 'ALERT'; message: string }
export interface ProjectOverview {
  projectId: string;
  progressPercent: number | null;
  source: 'JOURNAL' | 'MILESTONES' | 'NONE';
  milestones: { total: number; done: number; late: number; percent: number | null; next: { id: string; title: string; dueDate: string } | null };
  schedule: { elapsedPercent: number | null; daysLeft: number | null; overdue: boolean };
  budgetPercent: number | null;
  lastJournalAt: string | null;
  insights: Insight[];
  funding: FundingSummary;
  /** Droits de l'appelant sur ce projet (calculés par le serveur). */
  permissions: { canWrite: boolean; canManageFunds: boolean };
}
export interface ProgressLite {
  progressPercent: number | null;
  source: 'JOURNAL' | 'MILESTONES' | 'NONE';
  milestonesTotal: number;
  milestonesDone: number;
  milestonesLate: number;
}

const P = '/project-life';

export const projectLifeApi = {
  progress: (ids: string[]) =>
    ids.length === 0
      ? Promise.resolve({} as Record<string, ProgressLite>)
      : http<Record<string, ProgressLite>>(`${P}/progress?ids=${encodeURIComponent(ids.slice(0, 100).join(','))}`),

  overview: (projectId: string) => http<ProjectOverview>(`${P}/${projectId}/overview`),

  // Journal
  journal: (projectId: string) => http<JournalEntry[]>(`${P}/${projectId}/journal`),
  createJournal: (projectId: string, body: JournalInput) =>
    http<JournalEntry, JournalInput>(`${P}/${projectId}/journal`, { method: 'POST', body }),
  updateJournal: (updateId: string, body: JournalInput) =>
    http<JournalEntry, JournalInput>(`${P}/journal/${updateId}`, { method: 'PATCH', body }),
  deleteJournal: (updateId: string) => http<{ ok: true }>(`${P}/journal/${updateId}`, { method: 'DELETE' }),

  // Jalons
  milestones: (projectId: string) => http<Milestone[]>(`${P}/${projectId}/milestones`),
  createMilestone: (projectId: string, body: MilestoneInput) =>
    http<Milestone, MilestoneInput>(`${P}/${projectId}/milestones`, { method: 'POST', body }),
  updateMilestone: (id: string, body: MilestoneInput) =>
    http<Milestone, MilestoneInput>(`${P}/milestones/${id}`, { method: 'PATCH', body }),
  completeMilestone: (id: string) => http<Milestone>(`${P}/milestones/${id}/complete`, { method: 'POST' }),
  reopenMilestone: (id: string) => http<Milestone>(`${P}/milestones/${id}/reopen`, { method: 'POST' }),
  deleteMilestone: (id: string) => http<{ ok: true }>(`${P}/milestones/${id}`, { method: 'DELETE' }),

  // Financeurs
  fundings: (projectId: string) => http<FundingList>(`${P}/${projectId}/fundings`),
  createFunding: (projectId: string, body: FundingInput) =>
    http<Funding, FundingInput>(`${P}/${projectId}/fundings`, { method: 'POST', body }),
  updateFunding: (id: string, body: FundingInput) =>
    http<Funding, FundingInput>(`${P}/fundings/${id}`, { method: 'PATCH', body }),
  receiveFunding: (id: string, opts: { receivedAt?: string; postToLedger?: boolean } = {}) =>
    http<Funding, { receivedAt?: string; postToLedger?: boolean }>(`${P}/fundings/${id}/receive`, { method: 'POST', body: opts }),
  deleteFunding: (id: string) => http<{ ok: true }>(`${P}/fundings/${id}`, { method: 'DELETE' }),
};
