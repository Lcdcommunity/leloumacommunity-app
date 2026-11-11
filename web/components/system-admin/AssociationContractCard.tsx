// web/components/system-admin/AssociationContractCard.tsx
//
// v1.0 — 🆕 NOUVEAU : carte « Contrat » de la fiche d'une association (console Grand Chef).
//   Statut du contrat (en attente / signé / annulé), résumé financier, preuve de signature, PDF, renvoi du
//   contrat (nouveau lien), annulation, et création d'un contrat pour une association DÉJÀ déployée.
//   Autonome (styles préfixés acc-), mobile d'abord, couleurs var(--rôle-couleur, couleur d'origine).
//
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { adminContractApi, defaultContractForm, toContractPayload, type AdminContract, type ContractForm } from '../../lib/contract-api';
import { ContractTermsFields } from '../contract/ContractTermsFields';

const CSS = `
  .acc { display: flex; flex-direction: column; gap: .85rem; }
  .acc-item { border: 1px solid var(--bd-e5e7eb, #E5E7EB); border-radius: 16px; padding: .95rem 1rem; background: var(--bg-ffffff, #FFFFFF); box-shadow: 0 2px 10px rgba(15,23,42,.05); animation: acc-in .35s ease-out both; }
  .acc-top { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; justify-content: space-between; margin-bottom: .6rem; }
  .acc-ref { font-weight: 800; font-size: .92rem; word-break: break-all; }
  .acc-chip { display: inline-flex; align-items: center; gap: .3rem; font-size: .72rem; font-weight: 800; padding: .25rem .65rem; border-radius: 999px; }
  .acc-chip.signed { background: var(--bg-d1fae5, #D1FAE5); color: var(--fg-047857, #047857); }
  .acc-chip.pending { background: var(--bg-fef3c7, #FEF3C7); color: var(--fg-92400e, #92400E); }
  .acc-chip.cancelled { background: var(--bg-fee2e2, #FEE2E2); color: var(--fg-b91c1c, #B91C1C); }
  .acc-grid { display: grid; grid-template-columns: 1fr 1fr; gap: .45rem .8rem; font-size: .8rem; margin-bottom: .6rem; }
  @media (max-width: 420px) { .acc-grid { grid-template-columns: 1fr; } }
  .acc-grid small { display: block; font-size: .64rem; text-transform: uppercase; letter-spacing: .05em; color: var(--fg-6b7280, #6B7280); font-weight: 700; }
  .acc-grid span { font-weight: 700; word-break: break-word; }
  .acc-proof { background: var(--bg-ecfdf5, #ECFDF5); border: 1px solid var(--bd-a7f3d0, #A7F3D0); color: var(--fg-065f46, #065F46); border-radius: 12px; padding: .55rem .75rem; font-size: .76rem; line-height: 1.5; margin-bottom: .6rem; word-break: break-all; }
  .acc-actions { display: flex; flex-wrap: wrap; gap: .45rem; }
  .acc-btn { appearance: none; cursor: pointer; font-family: inherit; font-weight: 700; font-size: .78rem; padding: .5rem .85rem; border-radius: 10px; border: 1px solid var(--bd-ddd6fe, #DDD6FE); background: var(--bg-f5f3ff, #F5F3FF); color: var(--fg-6d28d9, #6D28D9); transition: transform .15s, opacity .15s; }
  .acc-btn:hover:not(:disabled) { transform: translateY(-1px); }
  .acc-btn:disabled { opacity: .55; cursor: not-allowed; }
  .acc-btn.danger { background: var(--bg-fef2f2, #FEF2F2); border-color: var(--bd-fecaca, #FECACA); color: var(--fg-b91c1c, #B91C1C); }
  .acc-btn.main { background: linear-gradient(135deg, #7C3AED, #C026D3); border-color: transparent; color: #fff; }
  .acc-msg { font-size: .8rem; font-weight: 600; border-radius: 10px; padding: .55rem .75rem; }
  .acc-msg.ok { background: var(--bg-ecfdf5, #ECFDF5); color: var(--fg-047857, #047857); }
  .acc-msg.ko { background: var(--bg-fef2f2, #FEF2F2); color: var(--fg-b91c1c, #B91C1C); }
  .acc-empty { text-align: center; color: var(--fg-6b7280, #6B7280); font-size: .85rem; padding: .4rem 0; }
  .acc-form { border: 1px dashed var(--bd-c4b5fd, #C4B5FD); border-radius: 16px; padding: 1rem; background: var(--bg-faf9ff, #FAF9FF); }
  @keyframes acc-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
`;

function fmtDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
}

export function AssociationContractCard({ associationId, defaultCurrency, country }: { associationId: string; defaultCurrency?: string; country?: string | null }) {
  const [items, setItems] = useState<AdminContract[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'ko'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<ContractForm>(() => ({ ...defaultContractForm(), currency: defaultCurrency || 'EUR' }));

  // (chaîne de promesses plutôt qu'async/await : évite l'erreur ESLint react-hooks/set-state-in-effect)
  const load = useCallback((): Promise<void> => {
    return adminContractApi.list(associationId)
      .then((rows) => { setItems(rows); })
      .catch((e: unknown) => { setMsg({ kind: 'ko', text: e instanceof Error ? e.message : 'Chargement des contrats impossible.' }); })
      .finally(() => setLoading(false));
  }, [associationId]);

  useEffect(() => { void load(); }, [load]);

  const run = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    setMsg(null);
    try {
      const text = await fn();
      if (text) setMsg({ kind: 'ok', text });
      await load();
    } catch (e) {
      setMsg({ kind: 'ko', text: e instanceof Error ? e.message : 'Action impossible.' });
    } finally {
      setBusy(null);
      setConfirmCancel(null);
    }
  };

  const hasPending = items.some((c) => c.status === 'PENDING_SIGNATURE');

  return (
    <div className="acc">
      <style>{CSS}</style>
      {msg && <div className={`acc-msg ${msg.kind}`}>{msg.text}</div>}

      {loading ? (
        <div className="acc-empty">Chargement…</div>
      ) : items.length === 0 ? (
        <div className="acc-empty">Aucun contrat pour cette association.</div>
      ) : (
        items.map((c) => (
          <div className="acc-item" key={c.id}>
            <div className="acc-top">
              <span className="acc-ref">{c.reference}</span>
              <span className={`acc-chip ${c.status === 'SIGNED' ? 'signed' : c.status === 'CANCELLED' ? 'cancelled' : 'pending'}`}>
                {c.status === 'SIGNED' ? '✔ Signé' : c.status === 'CANCELLED' ? '✕ Annulé' : '● En attente de signature'}
              </span>
            </div>
            <div className="acc-grid">
              {c.summary.map((r, i) => <div key={i}><small>{r.label}</small><span>{r.value}</span></div>)}
              <div><small>Signataire</small><span>{c.signatoryName}</span></div>
              <div><small>E-mail</small><span>{c.signatoryEmail}</span></div>
              <div><small>Dernier envoi</small><span>{c.sentAt ? `${fmtDate(c.sentAt)} (${c.sendCount}×)` : 'Jamais envoyé'}</span></div>
            </div>
            {c.status === 'SIGNED' && (
              <div className="acc-proof">
                Signé par <b>{c.signedName}</b> le {fmtDate(c.signedAt)}{c.signedIp ? ` · IP ${c.signedIp}` : ''}<br />
                Empreinte SHA-256 : {c.documentHash}
              </div>
            )}
            <div className="acc-actions">
              <button className="acc-btn" disabled={busy !== null} onClick={() => run(`pdf-${c.id}`, async () => { await adminContractApi.downloadPdf(c.id, `${c.status === 'SIGNED' ? 'Contrat-signe' : 'Contrat'}-${c.reference}.pdf`); })}>
                ⬇ PDF
              </button>
              {c.status === 'PENDING_SIGNATURE' && (
                <>
                  <button className="acc-btn" disabled={busy !== null} onClick={() => run(`resend-${c.id}`, async () => (await adminContractApi.resend(c.id)).message)}>
                    {busy === `resend-${c.id}` ? 'Envoi…' : '✉ Renvoyer (nouveau lien)'}
                  </button>
                  {confirmCancel === c.id ? (
                    <>
                      <button className="acc-btn danger" disabled={busy !== null} onClick={() => run(`cancel-${c.id}`, async () => (await adminContractApi.cancel(c.id)).message)}>Confirmer l&apos;annulation</button>
                      <button className="acc-btn" onClick={() => setConfirmCancel(null)}>Non</button>
                    </>
                  ) : (
                    <button className="acc-btn danger" disabled={busy !== null} onClick={() => setConfirmCancel(c.id)}>Annuler le contrat</button>
                  )}
                </>
              )}
            </div>
          </div>
        ))
      )}

      {creating ? (
        <form
          className="acc-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run('create', async () => {
              const r = await adminContractApi.create(associationId, toContractPayload(form));
              setCreating(false);
              return r.message;
            });
          }}
        >
          <ContractTermsFields value={form} onChange={setForm} countryHint={country ?? undefined} showToggle={false} />
          <div className="acc-actions" style={{ marginTop: '1rem' }}>
            <button type="submit" className="acc-btn main" disabled={busy !== null}>{busy === 'create' ? 'Création…' : 'Créer et envoyer le contrat'}</button>
            <button type="button" className="acc-btn" onClick={() => setCreating(false)} disabled={busy !== null}>Annuler</button>
          </div>
        </form>
      ) : (
        <div className="acc-actions">
          <button className="acc-btn main" disabled={hasPending || busy !== null} title={hasPending ? 'Un contrat est déjà en attente de signature' : undefined} onClick={() => { setCreating(true); setMsg(null); }}>
            ＋ Nouveau contrat
          </button>
        </div>
      )}
    </div>
  );
}
