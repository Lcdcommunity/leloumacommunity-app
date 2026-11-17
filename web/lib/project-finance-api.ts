// web/lib/project-finance-api.ts
//
// v1.0 — 🆕 NOUVEAU (audit des projets) : client des routes du module backend `project-finance`
//   (budget réalisé, rattachement des dépenses, changement de statut). Chaque route existe côté API :
//   GET /project-finance/summary · GET /project-finance/:id · GET /project-finance/:id/linkable-expenses ·
//   PATCH /project-finance/expenses/:expenseId/project · PATCH /project-finance/:id/status.
//
import { http } from './http';
import type { LinkedExpense, ProjectFinance, ProjectStatus } from '../types/project';

export const projectFinanceApi = {
  /** Synthèses de plusieurs projets en une requête (visibilité identique à la liste des projets). */
  summaries: (ids: string[]) =>
    ids.length === 0
      ? Promise.resolve({} as Record<string, ProjectFinance>)
      : http<Record<string, ProjectFinance>>(`/project-finance/summary?ids=${encodeURIComponent(ids.slice(0, 100).join(','))}`),

  detail: (projectId: string) =>
    http<{ finance: ProjectFinance; expenses: LinkedExpense[] }>(`/project-finance/${projectId}`),

  linkable: (projectId: string, q?: string) =>
    http<LinkedExpense[]>(`/project-finance/${projectId}/linkable-expenses${q ? `?q=${encodeURIComponent(q)}` : ''}`),

  linkExpense: (expenseId: string, projectId: string | null) =>
    http<{ ok: boolean }, { projectId: string | null }>(`/project-finance/expenses/${expenseId}/project`, {
      method: 'PATCH',
      body: { projectId },
    }),

  changeStatus: (projectId: string, status: ProjectStatus, comment?: string) =>
    http<{ ok: boolean; status: ProjectStatus; changed: boolean }, { status: string; comment?: string }>(
      `/project-finance/${projectId}/status`,
      { method: 'PATCH', body: { status, comment } },
    ),
};
