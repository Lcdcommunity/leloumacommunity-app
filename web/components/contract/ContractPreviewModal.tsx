// web/components/contract/ContractPreviewModal.tsx
//
// v1.0 — 🆕 NOUVEAU : aperçu plein écran (feuille mobile / fenêtre bureau) du contrat avant déploiement.
//   Rien n'est enregistré : c'est le même texte que celui qui sera figé et envoyé.
//
'use client';

import React from 'react';
import type { ContractDocument, SummaryRow } from '../../lib/contract-api';
import { ContractDocumentView } from './ContractDocumentView';

const CSS = `
  .cpm-bg { position: fixed; inset: 0; z-index: 1000; background: rgba(15,23,42,.6); display: flex; align-items: flex-end; justify-content: center; animation: cpm-fade .2s ease-out; }
  @media (min-width: 760px) { .cpm-bg { align-items: center; padding: 1.5rem; } }
  .cpm { width: 100%; max-width: 860px; max-height: 94vh; background: var(--bg-ffffff, #FFFFFF); color: var(--fg-111827, #111827); border-radius: 22px 22px 0 0; display: flex; flex-direction: column; box-shadow: 0 -10px 40px rgba(0,0,0,.3); animation: cpm-up .3s cubic-bezier(.2,.9,.3,1); }
  @media (min-width: 760px) { .cpm { border-radius: 22px; } }
  .cpm-head { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: .95rem 1.1rem; border-bottom: 1px solid var(--bd-e5e7eb, #E5E7EB); }
  .cpm-head b { font-size: 1rem; }
  .cpm-x { border: none; background: var(--bg-f1f5f9, #F1F5F9); color: var(--fg-334155, #334155); width: 36px; height: 36px; border-radius: 50%; cursor: pointer; font-size: 1.1rem; }
  .cpm-body { overflow-y: auto; padding: 1rem 1.1rem 1.4rem; -webkit-overflow-scrolling: touch; }
  .cpm-sum { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: .5rem; margin-bottom: 1rem; }
  .cpm-sum div { background: var(--bg-f5f3ff, #F5F3FF); border: 1px solid var(--bd-ddd6fe, #DDD6FE); border-radius: 12px; padding: .5rem .7rem; }
  .cpm-sum small { display: block; font-size: .64rem; text-transform: uppercase; letter-spacing: .05em; color: var(--fg-6d28d9, #6D28D9); font-weight: 800; }
  .cpm-sum span { font-weight: 800; font-size: .92rem; }
  .cpm-warn { background: var(--bg-fffbeb, #FFFBEB); color: var(--fg-92400e, #92400E); border: 1px solid var(--bd-fde68a, #FDE68A); border-radius: 12px; padding: .6rem .8rem; font-size: .8rem; margin-bottom: 1rem; }
  @keyframes cpm-fade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes cpm-up { from { transform: translateY(30px); opacity: 0; } to { transform: none; opacity: 1; } }
`;

export function ContractPreviewModal(props: {
  open: boolean;
  onClose: () => void;
  loading?: boolean;
  error?: string | null;
  document: ContractDocument | null;
  summary: SummaryRow[];
}) {
  if (!props.open) return null;
  return (
    <div className="cpm-bg" onClick={(e) => { if (e.target === e.currentTarget) props.onClose(); }}>
      <style>{CSS}</style>
      <div className="cpm" role="dialog" aria-modal="true" aria-label="Aperçu du contrat">
        <div className="cpm-head">
          <b>Aperçu du contrat</b>
          <button type="button" className="cpm-x" onClick={props.onClose} aria-label="Fermer">✕</button>
        </div>
        <div className="cpm-body">
          {props.loading && <p>Génération de l&apos;aperçu…</p>}
          {props.error && <div className="cpm-warn">{props.error}</div>}
          {props.document && (
            <>
              <div className="cpm-warn">Aperçu non contractuel : la référence, la date d&apos;émission et l&apos;empreinte seront fixées au déploiement.</div>
              <div className="cpm-sum">{props.summary.map((r, i) => <div key={i}><small>{r.label}</small><span>{r.value}</span></div>)}</div>
              <ContractDocumentView doc={props.document} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
