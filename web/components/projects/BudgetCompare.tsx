// web/components/projects/BudgetCompare.tsx
//
// v1.0 — 🆕 NOUVEAU (audit des projets) : budget PRÉVU et budget RÉALISÉ côte à côte, avec une barre à deux
//   segments (réalisé plein, engagé en attente clair) et le taux d'exécution ; dépassement signalé.
//   Composant autonome (styles `bc-`), thème sombre via variables CSS, sans <table>, mobile d'abord.
//   Repli : sans synthèse serveur, utilise les montants de la fiche (`planned` / `spentFallback`).
//
'use client';

import { formatCurrency } from '../../lib/format';
import type { ProjectFinance } from '../../types/project';

export function BudgetCompare({
  finance,
  planned,
  spentFallback,
  currency,
  compact = false,
}: {
  finance?: ProjectFinance | null;
  planned?: number | null;
  spentFallback?: number | null;
  currency?: string | null;
  compact?: boolean;
}) {
  const cur = finance?.currency ?? currency ?? 'EUR';
  const plan = finance ? finance.planned : planned ?? null;
  const realised = finance ? finance.realised : spentFallback ?? 0;
  const engaged = finance?.engaged ?? 0;
  const rate = plan && plan > 0 ? (realised / plan) * 100 : null;
  const engagedRate = plan && plan > 0 ? (engaged / plan) * 100 : 0;
  const over = plan !== null && plan > 0 && realised > plan;
  const warn = !over && plan !== null && plan > 0 && ((realised + engaged) / plan) * 100 >= 80;
  const barColor = over ? 'linear-gradient(90deg,#F97316,#DC2626)' : warn ? 'linear-gradient(90deg,#F59E0B,#D97706)' : 'linear-gradient(90deg,#2563EB,#60A5FA)';
  const realisedPct = Math.min(100, rate ?? 0);
  const engagedPct = Math.min(100 - realisedPct, engagedRate);

  return (
    <div className="bc-wrap">
      <style>{`
        .bc-wrap { width: 100%; }
        .bc-cols { display: grid; grid-template-columns: 1fr 1fr; gap: .6rem; }
        .bc-col { background: var(--bg-f8fafc, #F8FAFC); border: 1px solid var(--bd-e2e8f0, #E2E8F0); border-radius: 12px; padding: .55rem .7rem; min-width: 0; }
        .bc-lab { font-size: .62rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--fg-94a3b8, #94A3B8); margin-bottom: .2rem; }
        .bc-val { font-family: 'DM Mono', monospace; font-weight: 700; font-size: ${compact ? '.8rem' : '.92rem'}; color: var(--fg-0f172a, #0F172A); overflow-wrap: anywhere; }
        .bc-val.over { color: #DC2626; }
        .bc-bar { height: 9px; background: var(--bg-f1f5f9, #F1F5F9); border-radius: 99px; overflow: hidden; display: flex; margin-top: .55rem; }
        .bc-fill { height: 100%; transition: width .9s cubic-bezier(.22,1,.36,1); }
        .bc-eng { height: 100%; background: repeating-linear-gradient(45deg, #BFDBFE, #BFDBFE 4px, #DBEAFE 4px, #DBEAFE 8px); }
        .bc-foot { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .3rem; margin-top: .35rem; font-size: .7rem; font-weight: 700; color: var(--fg-64748b, #64748B); }
        .bc-foot .warn { color: #D97706; } .bc-foot .over { color: #DC2626; }
        .bc-src { font-weight: 600; font-size: .64rem; color: var(--fg-94a3b8, #94A3B8); }
      `}</style>
      <div className="bc-cols">
        <div className="bc-col">
          <div className="bc-lab">Budget prévu</div>
          <div className="bc-val">{plan !== null && plan !== undefined ? formatCurrency(plan, cur) : '—'}</div>
        </div>
        <div className="bc-col">
          <div className="bc-lab">Budget réalisé</div>
          <div className={`bc-val${over ? ' over' : ''}`}>{formatCurrency(realised, cur)}</div>
        </div>
      </div>
      {plan !== null && plan > 0 && (
        <>
          <div className="bc-bar" role="img" aria-label={`Budget réalisé : ${Math.round(rate ?? 0)} %`}>
            <div className="bc-fill" style={{ width: `${realisedPct}%`, background: barColor }} />
            {engagedPct > 0 && <div className="bc-eng" style={{ width: `${engagedPct}%` }} />}
          </div>
          <div className="bc-foot">
            <span className={over ? 'over' : warn ? 'warn' : ''}>
              {Math.round(rate ?? 0)} % réalisé{over ? ' · ⚠ dépassement' : warn ? ' · à surveiller' : ''}
            </span>
            {finance && finance.realisedSource === 'EXPENSES' && <span className="bc-src">justifié par {finance.validatedCount} dépense{finance.validatedCount > 1 ? 's' : ''}</span>}
            {finance && finance.realisedSource === 'MANUAL' && <span className="bc-src">montant saisi</span>}
          </div>
        </>
      )}
    </div>
  );
}
