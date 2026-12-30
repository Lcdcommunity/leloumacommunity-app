// web/lib/candidacies-api.ts
//
// v1.0 — 🆕 Candidatures aux élections, liste électorale et annonce des résultats.
// v1.1 — page « Les candidats ».
//
import { http } from './http';

export type CandidacyStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';

export interface OpenCandidacyElection {
  electionId: string;
  title: string;
  description?: string | null;
  endsAt: string;
  positions: Array<{ id: string; title: string }>;
  eligible: boolean;
  /** Le membre a-t-il une photo de profil (affichée sur la page des candidats) ? */
  hasPhoto: boolean;
  lateMonths: number;
  mine: {
    id: string;
    positionId: string;
    status: CandidacyStatus;
    motivation?: string | null;
    rejectionReason?: string | null;
  } | null;
}

export interface PublicCandidateElection {
  electionId: string;
  title: string;
  startsAt: string | null;
  voting: boolean;
  provisional: boolean;
  positions: Array<{
    id: string;
    title: string;
    candidates: Array<{
      id: string;
      name: string;
      photoUrl: string | null;
      antenna: string | null;
      motivation: string | null;
      isMe: boolean;
    }>;
  }>;
}

export interface AdminCandidacy {
  id: string;
  name: string;
  photoUrl: string | null;
  positionTitle: string;
  motivation: string | null;
  status: CandidacyStatus;
  rejectionReason: string | null;
  lateMonths: number;
  upToDate: boolean;
}

export interface ElectoralList {
  maxLateMonths: number | null;
  registered: number;
  total: number;
  members: Array<{ name: string; antenna: string | null; lateMonths: number; registered: boolean }>;
}

export interface AnnouncementPreview {
  announcedAt: string | null;
  positions: Array<{
    positionId: string;
    title: string;
    quorumReached: boolean | null;
    leaders: Array<{ candidateId: string; name: string; votes: number }>;
  }>;
}

export interface Announcement {
  electionId: string;
  title: string;
  announcedAt: string;
  youWon: boolean;
  positions: Array<{
    title: string;
    tied: string[];
    winner: { name: string; photoUrl: string | null; percentage: number } | null;
  }>;
}

const ADMIN = '/super-admin/candidacies';

export const candidaciesApi = {
  open: () => http<OpenCandidacyElection[]>('/candidacies/open'),
  candidates: () => http<PublicCandidateElection[]>('/candidacies/candidates'),
  apply: (positionId: string, motivation: string) =>
    http('/candidacies', { method: 'POST', body: { positionId, motivation: motivation || undefined } }),
  withdraw: (id: string) => http(`/candidacies/${id}`, { method: 'DELETE' }),
  announcement: () => http<{ announcement: Announcement | null }>('/election-announcement'),

  list: (electionId: string) => http<AdminCandidacy[]>(`${ADMIN}/election/${electionId}`),
  setOpen: (electionId: string, open: boolean, endsAt?: string) =>
    http(`${ADMIN}/election/${electionId}`, { method: 'PUT', body: endsAt ? { open, endsAt } : { open } }),
  approve: (id: string) => http(`${ADMIN}/${id}/approve`, { method: 'POST', body: {} }),
  reject: (id: string, reason: string) =>
    http(`${ADMIN}/${id}/reject`, { method: 'POST', body: { reason: reason || undefined } }),
  electoralList: (electionId: string) => http<ElectoralList>(`${ADMIN}/election/${electionId}/electoral-list`),
  preview: (electionId: string) => http<AnnouncementPreview>(`${ADMIN}/election/${electionId}/announcement`),
  announce: (electionId: string, tieBreaks: Record<string, string>) =>
    http(`${ADMIN}/election/${electionId}/announcement`, { method: 'POST', body: { tieBreaks } }),
};

export const frDate = (iso: string) => new Date(iso).toLocaleDateString('fr-FR');

/** Ajoute les « / » pendant la frappe : 05012027 → 05/01/2027. */
export function maskFrDate(input: string): string {
  const d = input.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/');
}

/** JJ/MM/AAAA → ISO (fin de journée, heure locale). Null si la date n'existe pas. */
export function frDateToEndOfDayIso(value: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!m) return null;
  const [day, month, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(year, month - 1, day, 23, 59, 59);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date.toISOString();
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Action impossible.');
