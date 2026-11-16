// web/lib/project-tracking-api.ts
//
// v1.1 — 🔥 CORRIGÉ : photos par relevé (`photoIds` dans saveEntry, `photos` dans la frise, `maxPhotos`,
//   `uploadPhoto`) et téléchargements authentifiés : fiche PDF, fiche vierge PDF, export Excel
//   (`downloadRecordPdf`, `downloadBlankPdf`, `downloadProjectXlsx`). Si le jeton a expiré (401),
//   un appel léger rafraîchit la session puis le téléchargement est retenté une fois.
//
// v1.0 — 🆕 NOUVEAU : client du module backend « project-tracking » (suivi de projet par fiches).
//   Fichier isolé (même principe que communications-api-client.ts) : api-client.ts n'est pas modifié.
//   Chaque route ci-dessous existe dans backend/src/modules/project-tracking/project-tracking.controller.ts
//   (chemin ET méthode HTTP).
//
import { http } from './http';
import { env } from './env';
import { getAccessToken } from './auth-store';
import { api } from './api-client';

export type Tone = 'good' | 'warn' | 'bad';
export type FieldType = 'text' | 'textarea' | 'select' | 'number' | 'date';
export type RecordStatus = 'ACTIVE' | 'COMPLETED' | 'CLOSED';

export interface FollowUpOption { value: string; label: string; tone?: Tone }
export interface FollowUpField {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  placeholder?: string;
  options?: FollowUpOption[];
}
export interface FollowUpCheckpoint { key: string; label: string; offsetMonths: number }
export interface FollowUpConfig {
  referenceDateLabel: string;
  infoFields: FollowUpField[];
  checkpoints: FollowUpCheckpoint[];
  entryFields: FollowUpField[];
  primaryEntryFieldKey?: string;
  titleFieldKeys?: string[];
  /** Photos autorisées par relevé (0 = désactivé). Absent sur d'anciens modèles = 4 côté serveur. */
  maxPhotosPerEntry?: number;
}

export type FieldValues = Record<string, string | number>;

export interface ProjectLite {
  id: string;
  title: string;
  status: string;
  antennaId: string | null;
  locationText?: string | null;
}

export interface OverviewItem {
  id: string;
  projectId: string;
  name: string;
  subjectLabel: string;
  isActive: boolean;
  project: ProjectLite;
  stats: { total: number; overdue: number; completed: number };
}

export interface ProjectDetail {
  id: string;
  name: string;
  subjectLabel: string;
  isActive: boolean;
  project: ProjectLite;
  config: FollowUpConfig;
  canEdit: boolean;
  stats: {
    total: number;
    completed: number;
    overdue: number;
    entries: number;
    expectedEntries: number;
    byState: { value: string | null; tone: Tone | null; count: number }[];
    byCheckpoint: { key: string; count: number }[];
    byAntenna: { antennaId: string; name: string; total: number }[];
  };
}

export interface PersonLite { id: string; firstName: string; lastName: string }

export interface RecordCard {
  id: string;
  antenna: { id: string; name: string } | null;
  createdBy: PersonLite | null;
  referenceDate: string;
  info: FieldValues;
  status: RecordStatus;
  entriesCount: number;
  totalCheckpoints: number;
  lastState: string | null;
  lastStateTone: Tone | null;
  lastEntryAt: string | null;
  nextDueAt: string | null;
  isOverdue: boolean;
  createdAt: string;
}

export interface RecordsPage { items: RecordCard[]; total: number; page: number; pageSize: number }

export interface PhotoRef { id: string; url: string }

export type TimelineState = 'done' | 'overdue' | 'soon' | 'upcoming';

export interface TimelineItem {
  key: string;
  label: string;
  offsetMonths: number;
  dueDate: string;
  state: TimelineState;
  entry: {
    observedAt: string;
    data: FieldValues;
    recordedBy: PersonLite | null;
    updatedAt: string;
    photos: PhotoRef[];
  } | null;
}

export interface RecordDetail extends RecordCard {
  followUp: {
    id: string;
    projectId: string;
    name: string;
    subjectLabel: string;
    projectTitle: string;
    config: FollowUpConfig;
    /** Photos autorisées par relevé (0 = désactivé). */
    maxPhotos: number;
  };
  canEdit: boolean;
  canDelete: boolean;
  timeline: TimelineItem[];
}

export interface TemplateItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  subjectLabel: string;
  isActive: boolean;
  config: FollowUpConfig;
  usedByProjects: number;
}

export interface TemplateInput {
  name: string;
  description?: string;
  subjectLabel?: string;
  config: FollowUpConfig;
}

const P = '/project-tracking';

function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const trackingApi = {
  overview: () => http<{ items: OverviewItem[] }>(`${P}/overview`),

  project: (projectId: string) => http<ProjectDetail>(`${P}/projects/${projectId}`),

  records: (
    projectId: string,
    params: { q?: string; status?: string; due?: string; state?: string; antennaId?: string; page?: number; pageSize?: number },
  ) => http<RecordsPage>(`${P}/projects/${projectId}/records${qs(params)}`),

  record: (id: string) => http<RecordDetail>(`${P}/records/${id}`),

  createRecord: (projectId: string, body: { info: FieldValues; referenceDate: string; antennaId?: string }) =>
    http<RecordDetail, typeof body>(`${P}/projects/${projectId}/records`, { method: 'POST', body }),

  updateRecord: (id: string, body: { info?: FieldValues; referenceDate?: string; closed?: boolean }) =>
    http<RecordDetail, typeof body>(`${P}/records/${id}`, { method: 'PATCH', body }),

  /** `photoIds` absent = photos inchangées ; tableau = liste complète (dans l'ordre). */
  saveEntry: (id: string, checkpointKey: string, body: { data: FieldValues; observedAt?: string; photoIds?: string[] }) =>
    http<RecordDetail, typeof body>(`${P}/records/${id}/entries/${encodeURIComponent(checkpointKey)}`, { method: 'PUT', body }),

  deleteRecord: (id: string) => http<{ ok: true }>(`${P}/records/${id}`, { method: 'DELETE' }),

  // ── Configuration (super admin) ──
  templates: () => http<{ items: TemplateItem[] }>(`${P}/templates`),

  createTemplate: (body: TemplateInput) => http<TemplateItem, TemplateInput>(`${P}/templates`, { method: 'POST', body }),

  updateTemplate: (id: string, body: Partial<TemplateInput> & { isActive?: boolean }) =>
    http<{ ok: true }, typeof body>(`${P}/templates/${id}`, { method: 'PATCH', body }),

  availableProjects: () => http<{ items: ProjectLite[] }>(`${P}/available-projects`),

  activate: (projectId: string, body: { templateId: string; name?: string }) =>
    http<{ id: string }, typeof body>(`${P}/projects/${projectId}/follow-up`, { method: 'POST', body }),

  setActive: (projectId: string, isActive: boolean) =>
    http<{ ok: true }, { isActive: boolean }>(`${P}/projects/${projectId}/follow-up`, { method: 'PATCH', body: { isActive } }),

  removeFollowUp: (projectId: string) => http<{ ok: true }>(`${P}/projects/${projectId}/follow-up`, { method: 'DELETE' }),

  // ── Photos ──
  /** Envoie une photo (déjà compressée côté navigateur) ; renvoie son identifiant de fichier. */
  uploadPhoto: async (file: File): Promise<PhotoRef> => {
    const up = await api.uploadFile(file, { category: 'PROJECT_IMAGE', folder: 'project-tracking' });
    return { id: up.id, url: up.url };
  },

  // ── Téléchargements (PDF / Excel) ──
  downloadRecordPdf: (recordId: string) => downloadFile(`${P}/records/${recordId}/pdf`, 'fiche-de-suivi.pdf'),

  downloadBlankPdf: (projectId: string) => downloadFile(`${P}/projects/${projectId}/blank-pdf`, 'fiche-vierge.pdf'),

  downloadProjectXlsx: (projectId: string, antennaId?: string) =>
    downloadFile(`${P}/projects/${projectId}/export.xlsx${qs({ antennaId })}`, 'suivi.xlsx'),
};

/** Nom de fichier proposé par le serveur (Content-Disposition), sinon `fallback`. */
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
    // jeton expiré : un appel léger rafraîchit la session (voir http.ts), puis on retente une fois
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
