//web/components/super-admin/PendingAccountsTable.tsx
// v1.2 — 🆕 « Numéro vérifié » (prouvé par WhatsApp).
//
// v1.1 — 🔥 CORRIGÉ (mobile) : le tableau (5 colonnes) débordait de l'écran et se retrouvait coupé
//   (« Nom | Email | S… »). Remplacé par une liste de CARTES ombrées, une par compte : nom, e-mail
//   (retour à la ligne automatique), statut, date et boutons Valider / Rejeter toujours visibles,
//   quelle que soit la largeur d'écran. Même nom de composant et mêmes props (aucun changement
//   pour la page appelante). Règle du back-office : jamais de <table>.
//
// v1.0 — liste des comptes en attente d'approbation (tableau).
//
'use client';

import React from 'react';
import type { UserSummary } from '../../types/user';
import { fullName, formatDate } from '../../lib/format';

const STATUS_LABEL: Record<string, string> = {
  PENDING_APPROVAL: 'En attente',
  EMAIL_UNVERIFIED: 'E-mail non vérifié',
  ACTIVE: 'Actif',
  REJECTED: 'Rejeté',
  SUSPENDED: 'Suspendu',
};

function initials(u: { firstName: string; lastName: string }): string {
  const a = (u.firstName || '').trim().charAt(0);
  const b = (u.lastName || '').trim().charAt(0);
  return (a + b).toUpperCase() || '?';
}

export function PendingAccountsTable({
  items,
  onApprove,
  onReject,
  loadingId,
}: {
  items: UserSummary[];
  onApprove: (id: string) => Promise<void>;
  onReject: (id: string) => Promise<void>;
  loadingId: string | null;
}) {
  return (
    <div className="pa-list">
      <style>{`
        .pa-list{display:grid;gap:.85rem;padding:1rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr))}
        .pa-card{background:var(--bg-ffffff, #FFFFFF);border:1px solid var(--bd-e2e8f0, #E2E8F0);border-radius:18px;padding:1rem;
          display:grid;gap:.8rem;min-width:0;box-shadow:0 1px 2px rgba(15,23,42,.05),0 8px 22px rgba(15,23,42,.07);
          opacity:0;transform:translateY(8px);animation:pa-in .45s cubic-bezier(.22,1,.36,1) forwards;
          transition:transform .2s,box-shadow .2s}
        .pa-card:hover{transform:translateY(-2px);box-shadow:0 2px 4px rgba(15,23,42,.06),0 14px 30px rgba(15,23,42,.11)}
        .pa-top{display:flex;gap:.75rem;align-items:center;min-width:0}
        .pa-avatar{flex:0 0 auto;width:44px;height:44px;border-radius:14px;display:grid;place-items:center;color:#fff;font-weight:900;
          font-size:.95rem;background:linear-gradient(135deg,#B91C1C,#DC2626);box-shadow:0 6px 14px rgba(220,38,38,.28)}
        .pa-id{min-width:0;flex:1}
        .pa-name{font-weight:800;font-size:.98rem;color:var(--fg-0f172a, #0F172A);overflow-wrap:anywhere;line-height:1.25}
        .pa-mail{font-size:.82rem;color:var(--fg-64748b, #64748B);overflow-wrap:anywhere;margin-top:.1rem}
        .pa-meta{display:flex;flex-wrap:wrap;gap:.45rem;align-items:center;font-size:.76rem;color:var(--fg-64748b, #64748B)}
        .pa-chip{display:inline-flex;align-items:center;gap:.3rem;padding:.22rem .6rem;border-radius:99px;font-weight:800;font-size:.7rem;
          background:var(--bg-fffbeb, #FFFBEB);color:var(--fg-b45309, #B45309);border:1px solid var(--bd-fcd34d, #FCD34D)}
        .pa-actions{display:grid;grid-template-columns:1fr 1fr;gap:.6rem}
        .pa-btn{min-height:44px;border-radius:12px;border:0;cursor:pointer;font-family:inherit;font-weight:800;font-size:.86rem;
          transition:transform .15s,box-shadow .2s,opacity .2s}
        .pa-btn:active{transform:scale(.97)}
        .pa-btn:disabled{opacity:.55;cursor:not-allowed}
        .pa-ok{background:linear-gradient(135deg,#059669,#10B981);color:#fff;box-shadow:0 6px 14px rgba(5,150,105,.28)}
        .pa-no{background:var(--bg-fef2f2, #FEF2F2);color:var(--fg-b91c1c, #B91C1C);border:1.5px solid var(--bd-fecaca, #FECACA)}
        .pa-btn:focus-visible{outline:3px solid #2563EB;outline-offset:2px}
        @keyframes pa-in{to{opacity:1;transform:none}}
        @media(max-width:540px){.pa-list{padding:.7rem}}
        @media(prefers-reduced-motion:reduce){.pa-card{animation:none;opacity:1;transform:none}}
      `}</style>

      {items.map((u, i) => {
        const busy = loadingId === u.id;
        return (
          <article key={u.id} className="pa-card" style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}>
            <div className="pa-top">
              <div className="pa-avatar" aria-hidden="true">{initials(u)}</div>
              <div className="pa-id">
                <div className="pa-name">{fullName(u) || 'Sans nom'}</div>
                <div className="pa-mail">{u.email}</div>
              </div>
            </div>

            <div className="pa-meta">
              <span className="pa-chip">{STATUS_LABEL[u.status] ?? u.status}</span>
              <span>Inscrit le {formatDate(u.createdAt)}</span>
              {u.phone ? <span>· {u.phone}</span> : null}
              {u.phoneVerified ? <span style={{ fontWeight: 700, color: 'var(--fg-15803d, #15803D)' }}>✅ Numéro vérifié</span> : null}
            </div>

            <div className="pa-actions">
              <button type="button" className="pa-btn pa-ok" disabled={busy} onClick={() => void onApprove(u.id)}>
                {busy ? '…' : 'Valider'}
              </button>
              <button type="button" className="pa-btn pa-no" disabled={busy} onClick={() => void onReject(u.id)}>
                Rejeter
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}