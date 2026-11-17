// web/components/elections/ElectionExtraActions.tsx
//
// v1.0 — 🆕 NOUVEAU (vote anonyme) : boutons « Archiver » (scrutin clôturé) et « Procès-verbal PDF »
//   (scrutin non brouillon) pour la carte d'un scrutin du back-office. Composant autonome (styles `eea-`,
//   cartes/boutons ombrés, aucune table), thème sombre via variables CSS, mobile : boutons pleine largeur.
//
'use client';

import { useState } from 'react';
import { electionsExtraApi } from '../../lib/elections-extra-api';
import type { ElectionStatus } from '../../types/election';

export function ElectionExtraActions({
  electionId,
  status,
  onChanged,
  notify,
}: {
  electionId: string;
  status: ElectionStatus;
  /** Appelé après un archivage réussi (recharger la liste). */
  onChanged: () => void | Promise<void>;
  notify: (message: string, type: 'success' | 'error') => void;
}) {
  const [busy, setBusy] = useState<'pv' | 'archive' | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);

  if (status === 'DRAFT') return null;

  const pv = async () => {
    setBusy('pv');
    try {
      await electionsExtraApi.downloadPv(electionId);
      notify('Procès-verbal téléchargé.', 'success');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Téléchargement impossible.', 'error');
    } finally {
      setBusy(null);
    }
  };

  const archive = async () => {
    setBusy('archive');
    try {
      await electionsExtraApi.archiveElection(electionId);
      notify('Scrutin archivé.', 'success');
      setConfirmArchive(false);
      await onChanged();
    } catch (e) {
      notify(e instanceof Error ? e.message : "Impossible d'archiver.", 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="eea-wrap">
      <style>{`
        .eea-wrap { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; margin-top: .6rem; }
        .eea-btn { display: inline-flex; align-items: center; justify-content: center; gap: .4rem; padding: .6rem .8rem; border-radius: 12px; border: 1px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-ffffff, #fff); color: var(--fg-0f172a, #0F172A); font: inherit; font-size: .8rem; font-weight: 700; cursor: pointer; box-shadow: 0 3px 10px rgba(15,23,42,.06); transition: transform .15s ease, box-shadow .15s ease; }
        .eea-btn:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 6px 16px rgba(15,23,42,.1); }
        .eea-btn:disabled { opacity: .55; cursor: not-allowed; }
        .eea-btn.danger { color: #92400E; border-color: #FDE68A; background: var(--bgc-fef3c7, #FFFBEB); }
        .eea-confirm { grid-column: 1 / -1; background: var(--bgc-fef3c7, #FFFBEB); border: 1px solid #FDE68A; border-radius: 14px; padding: .8rem; font-size: .8rem; color: #92400E; font-weight: 600; line-height: 1.5; }
        .eea-confirm-actions { display: flex; gap: .5rem; margin-top: .6rem; }
        .eea-confirm-actions .eea-btn { flex: 1; }
        @media (max-width: 420px) { .eea-wrap { grid-template-columns: 1fr; } }
      `}</style>

      <button className="eea-btn" onClick={() => void pv()} disabled={busy !== null}>
        {busy === 'pv' ? 'Génération…' : '📄 Procès-verbal PDF'}
      </button>

      {status === 'CLOSED' && !confirmArchive && (
        <button className="eea-btn danger" onClick={() => setConfirmArchive(true)} disabled={busy !== null}>
          🗄️ Archiver
        </button>
      )}

      {status === 'CLOSED' && confirmArchive && (
        <div className="eea-confirm">
          Archiver ce scrutin ? Il restera consultable mais ne pourra plus être modifié ni rouvert.
          <div className="eea-confirm-actions">
            <button className="eea-btn" onClick={() => setConfirmArchive(false)} disabled={busy !== null}>Annuler</button>
            <button className="eea-btn danger" onClick={() => void archive()} disabled={busy !== null}>
              {busy === 'archive' ? '…' : 'Confirmer'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
