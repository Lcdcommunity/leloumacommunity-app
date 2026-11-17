// web/components/projects/ProjectFinanceCard.tsx
//
// v1.0 — 🆕 NOUVEAU (audit des projets) : carte « Finances du projet » — budget prévu, RÉALISÉ, engagé (dépenses
//   en attente), reste à dépenser, taux d'exécution, fonds collectés, état de santé (OK / à surveiller / dépassement).
//   Pour les administrateurs (`canManage`) : liste des dépenses rattachées, détachement et rattachement d'une
//   dépense existante (le budget réalisé devient alors JUSTIFIÉ par des dépenses validées au lieu d'un montant saisi).
//   Autonome : styles `pfc-`, cartes ombrées (jamais de <table>), thème sombre via variables CSS, mobile d'abord.
//
'use client';

import { useCallback, useEffect, useState } from 'react';
import { projectFinanceApi } from '../../lib/project-finance-api';
import { formatCurrency, formatDate } from '../../lib/format';
import type { LinkedExpense, ProjectFinance } from '../../types/project';
import { BudgetCompare } from './BudgetCompare';

const HEALTH: Record<string, { label: string; color: string; bg: string }> = {
  OK: { label: 'Budget maîtrisé', color: '#059669', bg: 'rgba(16,185,129,.12)' },
  WATCH: { label: 'À surveiller', color: '#D97706', bg: 'rgba(245,158,11,.14)' },
  OVER: { label: 'Dépassement', color: '#DC2626', bg: 'rgba(220,38,38,.12)' },
  NO_BUDGET: { label: 'Budget non défini', color: '#64748B', bg: 'rgba(100,116,139,.12)' },
};

const EXPENSE_STATUS: Record<string, string> = {
  VALIDATED: 'Validée',
  PENDING_VALIDATION: 'En attente',
};

export function ProjectFinanceCard({
  projectId,
  canManage = false,
  onChanged,
}: {
  projectId: string;
  canManage?: boolean;
  onChanged?: () => void;
}) {
  const [data, setData] = useState<{ finance: ProjectFinance; expenses: LinkedExpense[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [picking, setPicking] = useState(false);
  const [candidates, setCandidates] = useState<LinkedExpense[] | null>(null);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void projectFinanceApi
      .detail(projectId)
      .then((d) => { if (alive) { setData(d); setError(null); } })
      .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : 'Finances indisponibles.'); });
    return () => { alive = false; };
  }, [projectId, version]);

  useEffect(() => {
    if (!picking) return;
    let alive = true;
    const timer = setTimeout(() => {
      void projectFinanceApi
        .linkable(projectId, search.trim() || undefined)
        .then((rows) => { if (alive) setCandidates(rows); })
        .catch((e: unknown) => { if (alive) { setCandidates([]); setActionError(e instanceof Error ? e.message : 'Chargement impossible.'); } });
    }, search ? 300 : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [picking, search, projectId, version]);

  const reload = useCallback(() => { setVersion((v) => v + 1); onChanged?.(); }, [onChanged]);

  const link = (expenseId: string | null, detachId?: string) => {
    const id = expenseId ?? detachId ?? '';
    setBusyId(id);
    setActionError(null);
    void projectFinanceApi
      .linkExpense(id, expenseId ? projectId : null)
      .then(() => reload())
      .catch((e: unknown) => setActionError(e instanceof Error ? e.message : 'Action impossible.'))
      .finally(() => setBusyId(null));
  };

  if (error && !data) {
    return <div className="pfc-card pfc-muted">{error}</div>;
  }
  if (!data) {
    return <div className="pfc-card pfc-muted">Chargement des finances…</div>;
  }

  const f = data.finance;
  const cur = f.currency;
  const h = HEALTH[f.health] ?? HEALTH.NO_BUDGET;

  return (
    <div className="pfc-card">
      <style>{`
        .pfc-card { background: var(--bg-ffffff, #fff); border: 1px solid var(--bd-e2e8f0, #E2E8F0); border-radius: 18px; padding: 1rem; box-shadow: 0 6px 22px rgba(15,23,42,.06); display: grid; gap: .9rem; }
        .pfc-muted { color: var(--fg-94a3b8, #94A3B8); font-size: .85rem; text-align: center; padding: 1.2rem; }
        .pfc-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; }
        .pfc-title { font-weight: 800; font-size: .95rem; color: var(--fg-0f172a, #0F172A); }
        .pfc-chip { font-size: .7rem; font-weight: 800; padding: .25rem .7rem; border-radius: 99px; }
        .pfc-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: .55rem; }
        .pfc-kpi { background: var(--bg-f8fafc, #F8FAFC); border: 1px solid var(--bd-e2e8f0, #E2E8F0); border-radius: 12px; padding: .55rem .7rem; min-width: 0; }
        .pfc-kpi b { display: block; font-family: 'DM Mono', monospace; font-size: .86rem; color: var(--fg-0f172a, #0F172A); overflow-wrap: anywhere; }
        .pfc-kpi span { font-size: .62rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--fg-94a3b8, #94A3B8); }
        .pfc-note { font-size: .74rem; color: var(--fg-64748b, #64748B); line-height: 1.5; background: var(--bg-f8fafc, #F8FAFC); border-radius: 12px; padding: .6rem .75rem; }
        .pfc-sec { font-size: .7rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--fg-64748b, #64748B); }
        .pfc-list { display: grid; gap: .5rem; }
        .pfc-exp { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .75rem; border: 1px solid var(--bd-e2e8f0, #E2E8F0); border-radius: 12px; padding: .6rem .75rem; background: var(--bg-ffffff, #fff); }
        .pfc-exp-main { flex: 1 1 160px; min-width: 0; }
        .pfc-exp-title { font-weight: 700; font-size: .84rem; color: var(--fg-0f172a, #0F172A); overflow-wrap: anywhere; }
        .pfc-exp-sub { font-size: .7rem; color: var(--fg-64748b, #64748B); }
        .pfc-exp-amt { font-family: 'DM Mono', monospace; font-weight: 700; font-size: .82rem; color: var(--fg-0f172a, #0F172A); }
        .pfc-btn { font: inherit; font-size: .76rem; font-weight: 700; border-radius: 10px; padding: .45rem .8rem; border: 1px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-ffffff, #fff); color: var(--fg-0f172a, #0F172A); cursor: pointer; box-shadow: 0 2px 8px rgba(15,23,42,.06); }
        .pfc-btn:disabled { opacity: .55; cursor: not-allowed; }
        .pfc-btn.primary { background: #2563EB; border-color: #2563EB; color: #fff; }
        .pfc-btn.ghost { color: #DC2626; }
        .pfc-input { width: 100%; box-sizing: border-box; padding: .55rem .75rem; border-radius: 10px; border: 1.5px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-ffffff, #fff); color: var(--fg-0f172a, #0F172A); font: inherit; font-size: .85rem; }
        .pfc-err { color: #DC2626; font-size: .76rem; font-weight: 600; }
      `}</style>

      <div className="pfc-head">
        <span className="pfc-title">Finances du projet</span>
        <span className="pfc-chip" style={{ color: h.color, background: h.bg }}>{h.label}</span>
      </div>

      <BudgetCompare finance={f} currency={cur} />

      <div className="pfc-kpis">
        <div className="pfc-kpi"><span>Engagé (en attente)</span><b>{formatCurrency(f.engaged, cur)}</b></div>
        <div className="pfc-kpi"><span>Reste à dépenser</span><b style={f.remaining !== null && f.remaining < 0 ? { color: '#DC2626' } : undefined}>{f.remaining === null ? '—' : formatCurrency(f.remaining, cur)}</b></div>
        {f.raised !== null && <div className="pfc-kpi"><span>Fonds collectés</span><b>{formatCurrency(f.raised, cur)}</b></div>}
        {f.commitmentRate !== null && <div className="pfc-kpi"><span>Engagement total</span><b>{Math.round(f.commitmentRate)} %</b></div>}
      </div>

      <div className="pfc-note">
        {f.realisedSource === 'EXPENSES' && `Le budget réalisé est calculé à partir de ${f.validatedCount} dépense${f.validatedCount > 1 ? 's' : ''} validée${f.validatedCount > 1 ? 's' : ''} rattachée${f.validatedCount > 1 ? 's' : ''} au projet.`}
        {f.realisedSource === 'MANUAL' && 'Le budget réalisé correspond au montant saisi dans la fiche du projet. Rattachez des dépenses validées pour le justifier automatiquement.'}
        {f.realisedSource === 'NONE' && 'Aucune dépense réalisée pour le moment.'}
        {f.foreignCurrencyCount > 0 && ` ${f.foreignCurrencyCount} dépense(s) dans une autre devise ne sont pas additionnées.`}
      </div>

      {canManage && (
        <>
          <div className="pfc-head">
            <span className="pfc-sec">Dépenses rattachées ({data.expenses.length})</span>
            <button className="pfc-btn primary" onClick={() => { setPicking((p) => !p); setActionError(null); }}>
              {picking ? 'Fermer' : '+ Rattacher une dépense'}
            </button>
          </div>

          {actionError && <div className="pfc-err" role="alert">{actionError}</div>}

          {picking && (
            <div className="pfc-list">
              <input className="pfc-input" placeholder="Rechercher une dépense par titre…" value={search} onChange={(e) => setSearch(e.target.value)} />
              {candidates === null && <div className="pfc-muted">Chargement…</div>}
              {candidates?.length === 0 && <div className="pfc-muted">Aucune dépense à rattacher.</div>}
              {candidates?.map((e) => (
                <div key={e.id} className="pfc-exp">
                  <div className="pfc-exp-main">
                    <div className="pfc-exp-title">{e.title}</div>
                    <div className="pfc-exp-sub">{formatDate(e.expenseDate)} · {EXPENSE_STATUS[e.status] ?? e.status}{e.antenna ? ` · ${e.antenna.name}` : ''}</div>
                  </div>
                  <span className="pfc-exp-amt">{formatCurrency(e.amount, e.currency)}</span>
                  <button className="pfc-btn" disabled={busyId === e.id} onClick={() => link(e.id)}>{busyId === e.id ? '…' : 'Rattacher'}</button>
                </div>
              ))}
            </div>
          )}

          <div className="pfc-list">
            {data.expenses.length === 0 && !picking && <div className="pfc-muted">Aucune dépense rattachée.</div>}
            {data.expenses.map((e) => (
              <div key={e.id} className="pfc-exp">
                <div className="pfc-exp-main">
                  <div className="pfc-exp-title">{e.title}</div>
                  <div className="pfc-exp-sub">{formatDate(e.expenseDate)} · {EXPENSE_STATUS[e.status] ?? e.status}{e.antenna ? ` · ${e.antenna.name}` : ''}</div>
                </div>
                <span className="pfc-exp-amt">{formatCurrency(e.amount, e.currency)}</span>
                <button className="pfc-btn ghost" disabled={busyId === e.id} onClick={() => link(null, e.id)}>{busyId === e.id ? '…' : 'Détacher'}</button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
