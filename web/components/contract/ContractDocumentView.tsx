// web/components/contract/ContractDocumentView.tsx
//
// v1.0 — 🆕 NOUVEAU : affichage lisible (mobile + bureau) d'un contrat structuré — parties, préambule,
//   articles, annexes. Utilisé par la page publique de signature et par l'aperçu avant déploiement.
//   Couleurs en var(--rôle-couleur, couleur d'origine) : compatible mode sombre.
//
'use client';

import React from 'react';
import type { ContractBlock, ContractDocument, ContractParty } from '../../lib/contract-api';

const CSS = `
  .cdv { font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif; color: var(--fg-111827, #111827); line-height: 1.65; font-size: 0.92rem; }
  .cdv h2 { font-size: 1.02rem; font-weight: 800; margin: 1.7rem 0 .55rem; color: var(--fg-1e3a8a, #1E3A8A); scroll-margin-top: 1rem; }
  .cdv h3 { font-size: .78rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--fg-3b82f6, #1448C8); margin: 0 0 .4rem; }
  .cdv p { margin: 0 0 .7rem; text-align: justify; hyphens: auto; }
  .cdv ul { margin: 0 0 .8rem; padding-left: 1.2rem; }
  .cdv li { margin-bottom: .35rem; text-align: justify; }
  .cdv-parties { display: grid; grid-template-columns: 1fr; gap: .75rem; margin-bottom: 1rem; }
  @media (min-width: 640px) { .cdv-parties { grid-template-columns: 1fr 1fr; } }
  .cdv-party { background: var(--bg-f8fafc, #F8FAFC); border: 1px solid var(--bd-e5e7eb, #E5E7EB); border-radius: 12px; padding: .85rem 1rem; font-size: .86rem; }
  .cdv-party b { display: block; font-size: .95rem; margin-bottom: .2rem; }
  .cdv-kv { border: 1px solid var(--bd-e5e7eb, #E5E7EB); border-radius: 12px; overflow: hidden; margin: 0 0 .9rem; }
  .cdv-kv-row { display: grid; grid-template-columns: 1fr; gap: .15rem; padding: .6rem .85rem; border-bottom: 1px solid var(--bd-f1f5f9, #F1F5F9); background: var(--bg-ffffff, #FFFFFF); }
  .cdv-kv-row:nth-child(odd) { background: var(--bg-f8fafc, #F8FAFC); }
  .cdv-kv-row:last-child { border-bottom: none; }
  .cdv-kv-k { font-weight: 700; font-size: .8rem; color: var(--fg-334155, #334155); }
  .cdv-kv-v { font-size: .88rem; }
  @media (min-width: 640px) { .cdv-kv-row { grid-template-columns: 30% 1fr; gap: 1rem; } }
  .cdv-table-wrap { overflow-x: auto; margin: 0 0 .9rem; border: 1px solid var(--bd-e5e7eb, #E5E7EB); border-radius: 12px; }
  .cdv-grid { display: grid; min-width: 520px; }
  .cdv-grid > div { padding: .55rem .8rem; border-bottom: 1px solid var(--bd-f1f5f9, #F1F5F9); font-size: .84rem; }
  .cdv-grid > .cdv-gh { background: var(--bg-e0e7ff, #E0E7FF); font-weight: 800; }
  .cdv-grid > .cdv-gr { text-align: right; font-variant-numeric: tabular-nums; }
  .cdv-preamble { background: var(--bg-eff6ff, #EFF6FF); border-left: 4px solid #1448C8; border-radius: 0 12px 12px 0; padding: .8rem 1rem .2rem; margin-bottom: .5rem; }
  .cdv-annex { margin-top: 2.2rem; padding-top: 1.2rem; border-top: 2px dashed var(--bd-cbd5e1, #CBD5E1); }
`;

function PartyCard({ title, p }: { title: string; p: ContractParty }) {
  return (
    <div className="cdv-party">
      <h3>{title}</h3>
      <b>{p.name}{p.legalForm ? ` — ${p.legalForm}` : ''}</b>
      {p.registrationNumber && <div>Immatriculation : {p.registrationNumber}</div>}
      {p.address && <div>Adresse : {p.address}</div>}
      {p.representativeName && <div>Représenté par : {p.representativeName}{p.representativeTitle ? `, ${p.representativeTitle}` : ''}</div>}
      {p.email && <div>E-mail : {p.email}</div>}
      {p.phone && <div>Téléphone : {p.phone}</div>}
    </div>
  );
}

function Block({ b }: { b: ContractBlock }) {
  if (b.kind === 'p') return <p>{b.text}</p>;
  if (b.kind === 'li') return <ul>{b.items.map((it, i) => <li key={i}>{it}</li>)}</ul>;
  if (b.kind === 'kv') {
    return (
      <div className="cdv-kv">
        {b.rows.map(([k, v], i) => (
          <div className="cdv-kv-row" key={i}><div className="cdv-kv-k">{k}</div><div className="cdv-kv-v">{v}</div></div>
        ))}
      </div>
    );
  }
  const cols = b.head.length;
  return (
    <div className="cdv-table-wrap">
      <div className="cdv-grid" style={{ gridTemplateColumns: `1.1fr 2fr ${cols > 2 ? '1fr' : ''}`.trim() }}>
        {b.head.map((h, i) => <div key={`h${i}`} className={`cdv-gh${i === cols - 1 ? ' cdv-gr' : ''}`}>{h}</div>)}
        {b.rows.flatMap((r, ri) => r.map((c, ci) => <div key={`${ri}-${ci}`} className={ci === cols - 1 ? 'cdv-gr' : ''}>{c}</div>))}
      </div>
    </div>
  );
}

export function ContractDocumentView({ doc }: { doc: ContractDocument }) {
  return (
    <div className="cdv">
      <style>{CSS}</style>
      <div className="cdv-parties">
        <PartyCard title="Le Prestataire" p={doc.provider} />
        <PartyCard title="Le Client" p={doc.client} />
      </div>
      <div className="cdv-preamble">
        <h3>Préambule</h3>
        {doc.preamble.map((t, i) => <p key={i}>{t}</p>)}
      </div>
      {doc.articles.map((a) => (
        <section key={a.key} id={`art-${a.number}`}>
          <h2>Article {a.number} — {a.title}</h2>
          {a.blocks.map((b, i) => <Block key={i} b={b} />)}
        </section>
      ))}
      {doc.annexes.map((a) => (
        <section key={a.key} id={`annexe-${a.number}`} className="cdv-annex">
          <h2>Annexe {a.number} — {a.title}</h2>
          {a.blocks.map((b, i) => <Block key={i} b={b} />)}
        </section>
      ))}
    </div>
  );
}
