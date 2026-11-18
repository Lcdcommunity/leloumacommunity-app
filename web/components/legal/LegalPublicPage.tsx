// web/components/legal/LegalPublicPage.tsx
//
// v1.0 — 🆕 NOUVEAU : page publique des mentions légales / de la politique de confidentialité, alimentée par
//   le MODÈLE UNIQUE du serveur (GET /public/legal) pour l'association du domaine courant. Remplace les
//   anciennes pages écrites en dur pour LCD (qui s'affichaient chez toutes les associations).
//   Mise en page et couleurs inchangées ; chargement en chaîne de promesses (règle ESLint
//   react-hooks/set-state-in-effect).
//
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import PageHero from '../PageHero';
import { legalPublicApi, resolveTenantFromLocation, type LegalBundle } from '../../lib/legal-api';
import { LEGAL_CSS, LegalSectionsView } from './LegalSectionsView';

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; bundle: LegalBundle };

const BACK_ARROW = (
  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" /></svg>
);

export function LegalPublicPage({ kind }: { kind: 'mentions' | 'privacy' }) {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    const { domain, code } = resolveTenantFromLocation();
    legalPublicApi
      .get(domain, code)
      .then((bundle) => { if (alive) setState({ status: 'ready', bundle }); })
      .catch((e: unknown) => {
        if (alive) setState({ status: 'error', message: e instanceof Error ? e.message : 'Page indisponible.' });
      });
    return () => { alive = false; };
  }, []);

  const shell: React.CSSProperties = {
    fontFamily: "'DM Sans', sans-serif",
    background: kind === 'mentions' ? 'var(--bg-faf7f2, #FAF7F2)' : 'var(--bg-f8fafc, #F8FAFC)',
    minHeight: '100vh',
    color: 'var(--fg-334155, #334155)',
  };

  if (state.status !== 'ready') {
    return (
      <div style={{ ...shell, display: 'grid', placeItems: 'center', padding: '2rem 1rem' }}>
        <div style={{ maxWidth: 520, width: '100%', background: 'var(--bg-ffffff, #fff)', borderRadius: 24, padding: '2rem', boxShadow: '0 10px 40px rgba(15,23,42,0.06)', textAlign: 'center' }}>
          <p style={{ margin: 0, fontSize: '0.95rem', lineHeight: 1.7, color: 'var(--fg-475569, #475569)' }}>
            {state.status === 'loading' ? 'Chargement…' : state.message}
          </p>
          {state.status === 'error' && (
            <Link href="/" style={{ display: 'inline-block', marginTop: '1rem', fontWeight: 700, color: 'var(--fg-2563eb, #2563EB)', textDecoration: 'none' }}>
              ← Retour à l&apos;accueil
            </Link>
          )}
        </div>
      </div>
    );
  }

  const { bundle } = state;
  const doc = kind === 'mentions' ? bundle.documents.mentions : bundle.documents.privacy;

  if (kind === 'mentions') {
    return (
      <div style={shell}>
        <style>{`
          .legal-page-body { padding: 0 1rem clamp(2rem, 5vw, 4rem); }
          .legal-container { max-width: 800px; margin: -3rem auto 0; position: relative; z-index: 3; background: var(--bg-ffffff, white); padding: clamp(1.5rem, 4vw, 3rem); border-radius: 24px; box-shadow: 0 10px 40px rgba(15,23,42,0.08); }
          ${LEGAL_CSS}
        `}</style>
        <PageHero
          crumbs={[{ label: 'Accueil', href: '/' }, { label: doc.title }]}
          title={doc.title}
          description={doc.description}
          logoUrl={bundle.logoUrl}
        />
        <div className="legal-page-body">
          <div className="legal-container">
            <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', color: 'var(--fg-2563eb, #2563EB)', fontWeight: 700, textDecoration: 'none', marginBottom: '1.75rem', fontSize: '0.85rem' }}>
              {BACK_ARROW}
              Retour à l&apos;accueil
            </Link>
            <LegalSectionsView doc={doc} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ ...shell, padding: 'clamp(2rem, 5vw, 4rem) 1rem' }}>
      <style>{`
        .legal-container { max-width: 800px; margin: 0 auto; background: var(--bg-ffffff, white); padding: clamp(1.5rem, 4vw, 3rem); border-radius: 24px; box-shadow: 0 10px 40px rgba(15,23,42,0.05); }
        .legal-title { font-family: 'Cormorant Garamond', serif; font-size: clamp(2rem, 5vw, 2.5rem); font-weight: 700; color: var(--fg-0f172a, #0F172A); margin-bottom: 0.5rem; line-height: 1.1; }
        .legal-subtitle { font-size: 0.9rem; font-weight: 600; color: var(--fg-dc2626, #DC2626); text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 2rem; background: var(--bg-fef2f2, #FEF2F2); display: inline-block; padding: 0.4rem 0.8rem; border-radius: 8px; border: 1px solid var(--bd-fecaca, #FECACA); }
        .legal-back { display: inline-flex; align-items: center; gap: 0.5rem; color: var(--fg-2563eb, #2563EB); font-weight: 700; text-decoration: none; margin-bottom: 2rem; font-size: 0.9rem; transition: transform 0.2s; }
        .legal-back:hover { transform: translateX(-4px); }
        ${LEGAL_CSS}
      `}</style>
      <div className="legal-container">
        <Link href="/" className="legal-back">
          {BACK_ARROW}
          Retour à l&apos;accueil
        </Link>
        <h1 className="legal-title">{doc.title}</h1>
        {doc.badge && <div className="legal-subtitle">{doc.badge}</div>}
        <LegalSectionsView doc={doc} />
      </div>
    </div>
  );
}
