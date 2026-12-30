// web/components/candidacies/MemberCandidacy.tsx
//
// v1.0 — 🆕 Page Élections du membre : candidater à un poste, suivre et retirer sa candidature.
//   N'affiche rien tant que le super admin n'a pas ouvert les candidatures.
//
'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { OpenCandidacyElection, candidaciesApi, errorText, frDate } from '../../lib/candidacies-api';

export function MemberCandidacy() {
  const [items, setItems] = useState<OpenCandidacyElection[]>([]);

  const load = useCallback(
    () =>
      candidaciesApi
        .open()
        .then(setItems)
        .catch(() => setItems([])),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  if (items.length === 0) return null;
  return (
    <div className="mcd">
      <style>{CSS}</style>
      {items.map((item) => (
        <Card key={item.electionId} item={item} reload={load} />
      ))}
    </div>
  );
}

function Card({ item, reload }: { item: OpenCandidacyElection; reload: () => Promise<void> }) {
  const [positionId, setPositionId] = useState('');
  const [motivation, setMotivation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mine = item.mine && item.mine.status !== 'WITHDRAWN' ? item.mine : null;

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
      await reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mcd-card">
      <header>
        <span className="mcd-chip">🙋 Candidatures jusqu’au {frDate(item.endsAt)}</span>
        <h2>{item.title}</h2>
        {item.eligible && <p className="mcd-ok">✓ Vous êtes inscrit(e) sur la liste électorale</p>}
      </header>

      {mine ? (
        <div className={`mcd-state ${mine.status}`}>
          <strong>
            {mine.status === 'PENDING' && '⏳ En attente de validation'}
            {mine.status === 'APPROVED' && '✅ Candidature acceptée'}
            {mine.status === 'REJECTED' && 'Candidature non retenue'}
          </strong>
          <span>Poste : {item.positions.find((p) => p.id === mine.positionId)?.title ?? '—'}</span>
          {mine.rejectionReason && <span>Motif : {mine.rejectionReason}</span>}
          {mine.status !== 'REJECTED' && !item.hasPhoto && (
            <Link href="/member/profile">📷 Ajoutez une photo : elle apparaîtra sur la page des candidats →</Link>
          )}
          {mine.status !== 'REJECTED' && (
            <button type="button" disabled={busy} onClick={() => void run(() => candidaciesApi.withdraw(mine.id))}>
              Retirer ma candidature
            </button>
          )}
        </div>
      ) : !item.eligible ? (
        <div className="mcd-state REJECTED">
          <strong>Candidature réservée aux membres à jour</strong>
          <span>Votre retard : {item.lateMonths} mois.</span>
          <Link href="/member/contributions">Voir mes cotisations →</Link>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => candidaciesApi.apply(positionId, motivation.trim()));
          }}
        >
          <fieldset>
            <legend>Choisissez votre poste</legend>
            {item.positions.map((p) => (
              <label key={p.id} className={positionId === p.id ? 'sel' : ''}>
                <input type="radio" name={item.electionId} checked={positionId === p.id} onChange={() => setPositionId(p.id)} />
                {p.title}
              </label>
            ))}
          </fieldset>
          <textarea
            rows={3}
            maxLength={1000}
            placeholder="Votre motivation (facultatif, visible par les électeurs)"
            value={motivation}
            onChange={(e) => setMotivation(e.target.value)}
          />
          <button type="submit" className="mcd-main" disabled={busy || !positionId}>
            {busy ? 'Envoi…' : 'Déposer ma candidature'}
          </button>
        </form>
      )}
      {error && <p className="mcd-error" role="alert">{error}</p>}
    </section>
  );
}

const CSS = `
.mcd+.ev-empty{margin-top:0}
.mcd{display:flex;flex-direction:column;gap:.9rem;margin:0 auto 1rem;width:100%;max-width:640px}
.mcd-card{background:var(--bg-ffffff,#fff);color:var(--fg-0f172a,#0F172A);border:1px solid var(--bd-e2e8f0,#E2E8F0);border-radius:20px;padding:1rem;box-shadow:0 10px 28px rgba(15,23,42,.09);animation:mcd-in .35s ease}
.mcd-card h2{margin:.5rem 0 .2rem;font-size:1.02rem}
.mcd-chip{display:inline-block;font-size:.7rem;font-weight:800;padding:.28rem .65rem;border-radius:99px;background:#EDE9FE;color:#6D28D9}
.mcd-ok{margin:.2rem 0 0;font-size:.76rem;color:#15803D}
.mcd form{display:flex;flex-direction:column;gap:.65rem;margin-top:.8rem}
.mcd fieldset{border:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.45rem}
.mcd legend{font-size:.76rem;font-weight:700;margin-bottom:.4rem;padding:0}
.mcd label{display:flex;align-items:center;gap:.6rem;min-height:44px;padding:0 .8rem;border-radius:13px;border:1.5px solid var(--bd-e2e8f0,#E2E8F0);font-size:.86rem;font-weight:600;cursor:pointer;transition:border-color .15s,background .15s}
.mcd label.sel{border-color:#6D28D9;background:var(--bg-f5f3ff,#F5F3FF)}
.mcd label input{accent-color:#6D28D9}
.mcd textarea{font:inherit;font-size:16px;border-radius:13px;border:1.5px solid var(--bd-cbd5e1,#CBD5E1);background:transparent;color:inherit;padding:.65rem;resize:vertical}
.mcd-main{min-height:46px;border:none;border-radius:13px;background:#6D28D9;color:#fff;font:inherit;font-weight:800;cursor:pointer}
.mcd-main:disabled{opacity:.5;cursor:not-allowed}
.mcd-state{display:flex;flex-direction:column;gap:.35rem;margin-top:.8rem;padding:.8rem;border-radius:14px;background:#FFFBEB;color:#92400E;font-size:.8rem}
.mcd-state.APPROVED{background:#ECFDF5;color:#065F46}
.mcd-state.REJECTED{background:#F8FAFC;color:#475569}
.mcd-state button{align-self:flex-start;margin-top:.3rem;min-height:36px;padding:0 .8rem;border-radius:11px;border:1.5px solid currentColor;background:transparent;color:inherit;font:inherit;font-size:.76rem;font-weight:700;cursor:pointer}
.mcd-state a{color:#1D4ED8;font-weight:700;text-decoration:none}
.mcd-error{margin:.6rem 0 0;font-size:.78rem;color:#B91C1C}
@keyframes mcd-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.mcd-card{animation:none}}
`;
