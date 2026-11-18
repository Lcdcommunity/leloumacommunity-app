// web/components/legal/LegalSectionsView.tsx
//
// v1.0 — 🆕 NOUVEAU : rendu d'un document légal structuré (sections, listes, cartes, encadré, devise).
//   Mêmes classes et mêmes couleurs (variables du thème sombre) que les anciennes pages écrites à la main :
//   l'apparence de /mentions-legales et /confidentialite est conservée.
//
'use client';

import React from 'react';
import type { LegalDocument } from '../../lib/legal-api';
import { LegalRichText } from './LegalRichText';

export const LEGAL_CSS = `
  .legal-section { margin-bottom: 2rem; }
  .legal-h2 { font-size: 1.1rem; font-weight: 800; color: var(--fg-1d4ed8, #1D4ED8); text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 0.75rem; display: flex; align-items: center; gap: 0.5rem; }
  .legal-p { font-size: 0.95rem; line-height: 1.7; margin-bottom: 1rem; color: var(--fg-475569, #475569); }
  .legal-list { padding-left: 1.5rem; margin-bottom: 1rem; }
  .legal-list li { font-size: 0.95rem; line-height: 1.7; margin-bottom: 0.5rem; color: var(--fg-475569, #475569); }
  .legal-strong { color: var(--fg-0f172a, #0F172A); font-weight: 700; }
  .legal-link { color: var(--fg-1d4ed8, #1D4ED8); font-weight: 700; text-decoration: underline; text-underline-offset: 2px; }
  .legal-link:hover { color: var(--fg-1e40af, #1E40AF); }
  .legal-divider { border: none; border-top: 1px solid var(--bd-e2e8f0, #E2E8F0); margin: 2.5rem 0; }
  .legal-kicker { font-size: 0.75rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--fg-64748b, #64748B); margin-bottom: 0.5rem; }
  .legal-motto { font-family: 'Cormorant Garamond', serif; font-style: italic; font-size: 1.15rem; color: var(--fg-1d4ed8, #1D4ED8); margin-bottom: 1.25rem; }
  .commission-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; margin-bottom: 1rem; }
  @media (max-width: 560px) { .commission-grid { grid-template-columns: 1fr; } }
  .commission-card { background: var(--bg-f8fafc, #F8FAFC); border: 1px solid var(--bd-e2e8f0, #E2E8F0); border-radius: 12px; padding: 0.9rem 1rem; }
  .commission-num { font-size: 0.68rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--fg-1d4ed8, #1D4ED8); margin-bottom: 0.3rem; }
  .commission-name { font-size: 0.85rem; font-weight: 600; color: var(--fg-334155, #334155); line-height: 1.5; }
  .legal-highlight { background: var(--bg-eff6ff, #EFF6FF); border: 1.5px solid var(--bd-bfdbfe, #BFDBFE); border-radius: 16px; padding: 1.25rem 1.5rem; margin-top: 1rem; }
`;

export function LegalSectionsView({ doc }: { doc: LegalDocument }) {
  return (
    <>
      {doc.sections.map((s) => (
        <React.Fragment key={s.id}>
          {s.kicker && <hr className="legal-divider" />}
          <div className="legal-section">
            {s.kicker && <div className="legal-kicker">{s.kicker}</div>}
            <h2 className="legal-h2">{s.number}. {s.title}</h2>
            {s.blocks.map((b, i) => {
              switch (b.kind) {
                case 'p':
                  return <p key={i} className="legal-p"><LegalRichText text={b.text} /></p>;
                case 'list':
                  return (
                    <ul key={i} className="legal-list">
                      {b.items.map((it, j) => <li key={j}><LegalRichText text={it} /></li>)}
                    </ul>
                  );
                case 'cards':
                  return (
                    <div key={i} className="commission-grid">
                      {b.cards.map((c, j) => (
                        <div key={j} className="commission-card">
                          {c.title && <div className="commission-num">{c.title}</div>}
                          <div className="commission-name"><LegalRichText text={c.text} /></div>
                        </div>
                      ))}
                    </div>
                  );
                case 'highlight':
                  return (
                    <div key={i} className="legal-highlight">
                      {b.paragraphs.map((t, j) => (
                        <p key={j} className="legal-p" style={{ marginBottom: j === b.paragraphs.length - 1 ? 0 : '0.5rem' }}>
                          <LegalRichText text={t} />
                        </p>
                      ))}
                    </div>
                  );
                case 'motto':
                  return <div key={i} className="legal-motto">{b.text}</div>;
                default:
                  return null;
              }
            })}
          </div>
        </React.Fragment>
      ))}
    </>
  );
}
