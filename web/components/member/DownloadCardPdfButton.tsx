// web/components/member/DownloadCardPdfButton.tsx
//
// v1.2 — 🔥 CORRIGÉ (multi-tenant) : charge aussi l'emblème de l'association, imprimé sur la carte.
//
// v1.1 — 🔥 CORRIGÉ (multi-tenant) : charge le nom et le logo de l'association du membre avant de générer la carte.
//
'use client';

import { useEffect, useRef, useState } from 'react';
import { api, type VirtualCardData } from '../../lib/api-client';
import { MembershipCardPrintable, type CardOrganization } from './MembershipCardPrintable';
import { generateMembershipCardPdf } from '../../lib/card-pdf';
import { useEmblem } from '../../hooks/useEmblem';
import { loadEmblem, peekEmblem } from '../../lib/emblem-api';

export function DownloadCardPdfButton({ card }: { card: VirtualCardData | null }) {
  const frontRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLDivElement>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [organization, setOrganization] = useState<CardOrganization | null>(null);
  const emblem = useEmblem();
  const ready = Boolean(organization && emblem);

  useEffect(() => {
    let off = false;
    api.getAssociation()
      .then((assoc: { name: string; logoUrl?: string | null; logoFile?: { url?: string | null } | null }) => {
        if (!off) setOrganization({ name: assoc.name, logoUrl: assoc.logoFile?.url || assoc.logoUrl || null });
      })
      .catch(() => {
        if (!off) setError('Impossible de charger les informations de l’association. Rechargez la page.');
      });
    void loadEmblem().then(() => {
      if (!off && !peekEmblem()) setError('Impossible de charger les informations de l’association. Rechargez la page.');
    });
    return () => { off = true; };
  }, []);

  async function handleDownload() {
    if (!card || !ready || !frontRef.current || !backRef.current) return;
    setGenerating(true);
    setError(null);
    try {
      await generateMembershipCardPdf({
        frontNode: frontRef.current,
        backNode: backRef.current,
        fileName: `carte-membre-${card.cardNumber?.replace(/[\s-]/g, '') || 'membre'}.pdf`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la génération du PDF.');
    } finally {
      setGenerating(false);
    }
  }

  if (!card) return null;

  return (
    <>
      {organization && emblem && (
        <div style={{ position: 'fixed', top: 0, left: '-9999px' }} aria-hidden="true">
          <MembershipCardPrintable card={card} organization={organization} emblem={emblem} frontRef={frontRef} backRef={backRef} />
        </div>
      )}

      <button type="button" className="dcp-btn" onClick={handleDownload} disabled={generating || !ready}>
        <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v12m0 0l-4-4m4 4l4-4M4 20h16" />
        </svg>
        {generating ? 'Génération du PDF…' : 'Télécharger ma carte (PDF)'}
      </button>

      {error && <p className="dcp-error">{error}</p>}

      <style>{`
        .dcp-btn {
          display: flex; align-items: center; justify-content: center; gap: 0.55rem;
          width: 100%; padding: 0.85rem; border-radius: 14px; margin-bottom: 1.25rem;
          border: 1.5px solid #1b5e42; background: #ffffff; color: #1b5e42;
          font-family: 'DM Sans', sans-serif; font-size: 0.85rem; font-weight: 700;
          cursor: pointer; transition: background 0.2s ease, transform 0.2s ease;
        }
        .dcp-btn:hover:not(:disabled) { background: #f0f7f4; transform: translateY(-1px); }
        .dcp-btn:disabled { opacity: 0.6; cursor: not-allowed; }
        .dcp-error { color: #b91c1c; font-size: 0.78rem; font-weight: 600; margin: -0.75rem 0 1rem; text-align: center; }
      `}</style>
    </>
  );
}