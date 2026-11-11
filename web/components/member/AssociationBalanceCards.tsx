// web/components/member/AssociationBalanceCards.tsx
//
// v1.0 — 🆕 NOUVEAU : cartes « solde global de l'association » PAR DEVISE.
//   Avant, la page « Vue d'ensemble » additionnait des cotisations en GNF, XOF, EUR… et
//   affichait le résultat en euros. Chaque devise a maintenant sa carte (cotisations
//   validées, dépenses, solde), montants dans leur devise d'origine, sans conversion.
//   Cartes ombrées, apparition en cascade, adaptées au mobile (1 colonne) ; l'animation
//   est coupée si l'appareil demande moins de mouvement.
//
'use client';

import { appLocale } from '../../lib/languages';
import { formatCurrency } from '../../lib/format';

export type CurrencyBalance = {
  currency: string;
  contributions: number;
  expenses: number;
  balance: number;
};

const ACCENTS: Record<string, string> = {
  GNF: '#D97706',
  EUR: '#2563EB',
  USD: '#059669',
  XOF: '#7C3AED',
  GBP: '#DB2777',
  CAD: '#DC2626',
  CHF: '#0891B2',
};

function currencyName(code: string): string {
  try {
    return new Intl.DisplayNames([appLocale()], { type: 'currency' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function AssociationBalanceCards({ items }: { items: CurrencyBalance[] }) {
  return (
    <>
      <style>{`
        .abc-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; }
        .abc-card {
          position: relative; overflow: hidden; background: var(--bg-ffffff, #fff);
          border: 1px solid var(--bd-e5e7eb, #E5E7EB); border-radius: 20px; padding: 18px 18px 16px;
          box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
          animation: abc-in 0.45s cubic-bezier(.22,1,.36,1) both;
        }
        .abc-card::before { content: ''; position: absolute; inset: 0 0 auto 0; height: 4px; background: var(--abc-accent); }
        .abc-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
        .abc-cur { font-size: 12px; font-weight: 700; letter-spacing: .08em; color: var(--abc-accent); }
        .abc-name { font-size: 12px; color: var(--fg-6b7280, #6B7280); text-align: right; }
        .abc-balance-label { font-size: 12px; color: var(--fg-6b7280, #6B7280); margin: 0; }
        .abc-balance { font-size: 28px; font-weight: 700; margin: 2px 0 14px; color: var(--fg-111827, #111827); word-break: break-word; }
        .abc-balance.neg { color: #DC2626; }
        .abc-rows { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .abc-row { background: var(--bg-f9fafb, #F9FAFB); border-radius: 14px; padding: 10px 12px; min-width: 0; }
        .abc-row span { display: block; font-size: 11px; color: var(--fg-6b7280, #6B7280); }
        .abc-row strong { display: block; font-size: 15px; margin-top: 2px; color: var(--fg-111827, #111827); word-break: break-word; }
        @keyframes abc-in { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
        @media (max-width: 480px) { .abc-grid { grid-template-columns: 1fr; } .abc-balance { font-size: 24px; } }
        @media (prefers-reduced-motion: reduce) { .abc-card { animation: none; } }
      `}</style>
      <div className="abc-grid">
        {items.map((it, i) => (
          <div
            key={it.currency}
            className="abc-card"
            style={{ ['--abc-accent' as string]: ACCENTS[it.currency] ?? '#2563EB', animationDelay: `${i * 70}ms` }}
          >
            <div className="abc-head">
              <span className="abc-cur">{it.currency}</span>
              <span className="abc-name" translate="no">{currencyName(it.currency)}</span>
            </div>
            <p className="abc-balance-label">Solde disponible</p>
            <p className={`abc-balance${it.balance < 0 ? ' neg' : ''}`}>{formatCurrency(it.balance, it.currency)}</p>
            <div className="abc-rows">
              <div className="abc-row">
                <span>Cotisations validées</span>
                <strong>{formatCurrency(it.contributions, it.currency)}</strong>
              </div>
              <div className="abc-row">
                <span>Dépenses</span>
                <strong>{formatCurrency(it.expenses, it.currency)}</strong>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
