// web/lib/elections-extra-api.ts
//
// v1.1 — (vote anonyme) : vote blanc (`castVote`), règles du scrutin (création / mise à jour), archivage et
//   téléchargement du procès-verbal PDF. Chaque route existe dans le backend :
//   POST /elections/vote · PATCH /super-admin/elections/:id/rules · PATCH /super-admin/elections/:id/status ·
//   POST /super-admin/elections · GET /super-admin/elections/:id/pv.pdf.
//
// v1.0 — 🆕 NOUVEAU (audit du scrutin) : GET /elections/closed.
//
import { http } from './http';
import { env } from './env';
import { getAccessToken } from './auth-store';
import type { ClosedElection, Election } from '../types/election';

export interface ElectionRulesInput {
  blankVoteEnabled?: boolean;
  /** 0 ou null = pas de quorum. */
  quorumPercent?: number | null;
  /** null = aucune condition ; 0 = à jour de cotisation ; n = retard toléré (mois). */
  maxLateMonths?: number | null;
}

function fileNameFrom(res: Response, fallback: string): string {
  const m = /filename="?([^";]+)"?/i.exec(res.headers.get('Content-Disposition') ?? '');
  return m?.[1] ? m[1] : fallback;
}

async function fetchBlob(path: string): Promise<Response> {
  const token = getAccessToken();
  return fetch(`${env.apiUrl.replace(/\/+$/, '')}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

/** Télécharge un fichier d'une route protégée (jeton en en-tête) et déclenche l'enregistrement. */
async function downloadFile(path: string, fallbackName: string): Promise<void> {
  let res = await fetchBlob(path);
  if (res.status === 401) {
    await http('/users/me').catch(() => undefined);
    res = await fetchBlob(path);
  }
  if (!res.ok) {
    let message = 'Téléchargement impossible.';
    try {
      const j = (await res.json()) as { message?: string | string[] };
      if (j?.message) message = Array.isArray(j.message) ? j.message.join(' ') : j.message;
    } catch { /* corps non JSON */ }
    throw new Error(message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileNameFrom(res, fallbackName);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export const electionsExtraApi = {
  /** Scrutins clôturés récents, dont le résultat final est consultable par les membres. */
  listClosedElections: async (): Promise<ClosedElection[]> => {
    try {
      return await http<ClosedElection[]>('/elections/closed');
    } catch {
      return [];
    }
  },

  /** Vote : un candidat, ou `blank: true` pour un vote blanc. Le bulletin est anonyme côté serveur. */
  castVote: (body: { positionId: string; candidateId?: string; blank?: boolean }) =>
    http<{ ok: boolean; id: string; positionId: string; blank: boolean }, typeof body>('/elections/vote', {
      method: 'POST',
      body,
    }),

  createElection: (body: { title: string; description?: string; startsAt?: string; endsAt?: string } & ElectionRulesInput) =>
    http<Election, typeof body>('/super-admin/elections', { method: 'POST', body }),

  updateRules: (electionId: string, body: ElectionRulesInput) =>
    http<Election, ElectionRulesInput>(`/super-admin/elections/${electionId}/rules`, { method: 'PATCH', body }),

  /** Archive un scrutin clôturé (il reste consultable, mais n'est plus supprimable ni réouvrable). */
  archiveElection: (electionId: string) =>
    http<Election, { status: string }>(`/super-admin/elections/${electionId}/status`, {
      method: 'PATCH',
      body: { status: 'ARCHIVED' },
    }),

  downloadPv: (electionId: string) => downloadFile(`/super-admin/elections/${electionId}/pv.pdf`, 'proces-verbal.pdf'),
};
