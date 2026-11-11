// web/app/(protected)/admin/transfers/new/page.tsx
//
// 🌍 LANGUES : dates et montants formatés dans la langue active (appLocale()) au lieu de 'fr-FR' en dur.
//
// v1.2 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
//
// v1.1 — 🔒 AJOUTÉ : affichage du solde disponible de l'antenne expéditrice
//   (dans sa devise, choisie automatiquement) et blocage de l'envoi si le
//   montant le dépasse (le backend refuse de toute façon : plafond de solde).
//
'use client';

import { appLocale } from '../../../../../lib/languages';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, type MyTransferAntenna, type TransferSenderInfo } from '@/lib/api-client';

type DestAntenna = { id: string; name: string; defaultCurrency: string; city?: string | null };

const SYM: Record<string, string> = {
  EUR: '€', USD: '$', GBP: '£', GNF: 'GNF', XOF: 'FCFA', CAD: 'CA$', CHF: 'CHF',
};

const inputStyle: React.CSSProperties = {
  width: '100%', border: '1px solid var(--bd-e2e8f0, #E2E8F0)', borderRadius: 10,
  padding: '.75rem 1rem', fontSize: '.9rem', color: 'var(--fg-0f172a, #0F172A)',
  boxSizing: 'border-box', fontFamily: 'inherit',
  background: 'var(--bg-ffffff, #fff)', outline: 'none',
};

const labelStyle: React.CSSProperties = {
  fontSize: '.75rem', fontWeight: 700, color: 'var(--fg-374151, #374151)',
  display: 'block', marginBottom: 6, letterSpacing: '.04em',
};

export default function NewTransferPage() {
  const router = useRouter();

  const [myAntennas, setMyAntennas]       = useState<MyTransferAntenna[]>([]);
  const [loadingAntennas, setLoadingAntennas] = useState(true);
  const [senderAntennaId, setSenderAntennaId] = useState('');

  const [dests, setDests]           = useState<DestAntenna[]>([]);
  const [destId, setDestId]         = useState('');
  const [sendAmt, setSendAmt]       = useState('');
  const [recvAmt, setRecvAmt]       = useState('');
  const [notes, setNotes]           = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError]           = useState('');
  const [senderInfo, setSenderInfo] = useState<TransferSenderInfo | null>(null);

  // Charge les antennes que l'admin gère
  useEffect(() => {
    void (async () => {
      const antennas = await api.getMyTransferAntennas();
      setMyAntennas(antennas);
      if (antennas.length > 0) setSenderAntennaId(antennas[0].id);
      setLoadingAntennas(false);
    })();
  }, []);

  // Recharge les destinations à chaque changement d'antenne expéditrice
  // Recharge les destinations à chaque changement d'antenne expéditrice
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!senderAntennaId) {
        if (!cancelled) setDests([]);
        return;
      }
      const d = await api.getTransferDestinations(senderAntennaId);
      if (cancelled) return;
      setDests(d);
      setDestId('');
      setRecvAmt('');
    })();
    return () => { cancelled = true; };
  }, [senderAntennaId]);

  // Solde disponible de l'antenne expéditrice (plafond de solde)
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!senderAntennaId) {
        if (!cancelled) setSenderInfo(null);
        return;
      }
      try {
        const info = await api.getTransferSenderInfo(senderAntennaId);
        if (!cancelled) setSenderInfo(info);
      } catch {
        if (!cancelled) setSenderInfo(null);
      }
    })();
    return () => { cancelled = true; };
  }, [senderAntennaId]);

  const sender      = myAntennas.find(a => a.id === senderAntennaId);
  const capActive   = !!senderInfo && senderInfo.balanceCheckEnabled !== false && typeof senderInfo.availableBalance === 'number';
  const available   = capActive ? Math.max(0, senderInfo!.availableBalance as number) : null;
  const overBalance = available !== null && +sendAmt > available;
  const dest         = dests.find(d => d.id === destId);
  const hasMultiple  = myAntennas.length > 1;
  const btnEnabled   = !submitting && !overBalance && !!senderAntennaId && !!destId && !!sendAmt && !!recvAmt && +sendAmt > 0 && +recvAmt > 0;

  const handleSubmit = async () => {
    if (!senderAntennaId) { setError('Sélectionnez une antenne expéditrice.'); return; }
    if (!destId || !sendAmt || !recvAmt) { setError('Tous les champs sont obligatoires.'); return; }
    if (+sendAmt <= 0 || +recvAmt <= 0)  { setError('Les montants doivent être positifs.'); return; }
    if (overBalance) { setError('Le montant dépasse le solde disponible de votre antenne.'); return; }
    setError('');
    setSubmitting(true);
    try {
      await api.createTransfer({
        senderAntennaId,
        receiverAntennaId: destId,
        sendAmount: +sendAmt,
        receiveAmount: +recvAmt,
        notes: notes.trim() || undefined,
      });
      router.push('/admin/transfers');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Une erreur est survenue.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ padding: '1.5rem', maxWidth: 600, margin: '0 auto', fontFamily: 'DM Sans, sans-serif' }}>

      {/* ── En-tête ── */}
      <button
        onClick={() => router.back()}
        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--fg-64748b, #64748B)',
                 fontSize: '.875rem', padding: 0, marginBottom: 12, fontFamily: 'inherit',
                 display: 'flex', alignItems: 'center', gap: 4 }}
      >
        ← Retour
      </button>
      <p style={{ fontSize: '.7rem', fontWeight: 700, letterSpacing: '.1em',
                  textTransform: 'uppercase', color: 'var(--fg-2563eb, #2563EB)', marginBottom: 4 }}>
        ADMIN ANTENNE
      </p>
      <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--fg-0f172a, #0F172A)', margin: '0 0 1.5rem' }}>
        Nouveau <span style={{ color: 'var(--fg-2563eb, #2563EB)' }}>Virement</span>
      </h1>

      {/* ── Formulaire card ── */}
      <div style={{ background: 'var(--bg-ffffff, #fff)', borderRadius: 20, boxShadow: '0 4px 24px rgba(0,0,0,.07)',
                    overflow: 'hidden' }}>

        {/* Header card */}
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--bd-f1f5f9, #F1F5F9)',
                      display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--bg-eff6ff, #EFF6FF)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="var(--fg-2563eb, #2563EB)" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M22 2L11 13M22 2l-7 20-4-9-9-4z" />
            </svg>
          </div>
          <div>
            <p style={{ margin: 0, fontWeight: 700, fontSize: '.95rem', color: 'var(--fg-0f172a, #0F172A)' }}>
              Détails du virement
            </p>
            <p style={{ margin: 0, fontSize: '.78rem', color: 'var(--fg-94a3b8, #94A3B8)' }}>
              Les fonds seront soumis à validation
            </p>
          </div>
        </div>

        <div style={{ padding: '1.5rem' }}>

          {/* Antenne expéditrice */}
          <div style={{ marginBottom: '1.25rem' }}>
            <span style={labelStyle}>
              ANTENNE EXPÉDITRICE {hasMultiple && <span style={{ color: 'var(--fg-ef4444, #EF4444)' }}>*</span>}
            </span>

            {loadingAntennas ? (
              <div style={{ ...inputStyle, background: 'var(--bg-f8fafc, #F8FAFC)', color: 'var(--fg-94a3b8, #94A3B8)' }}>
                Chargement de vos antennes…
              </div>
            ) : myAntennas.length === 0 ? (
              <div style={{ ...inputStyle, background: 'var(--bg-fef2f2, #FEF2F2)', color: 'var(--fg-991b1b, #991B1B)' }}>
                Aucune antenne active ne vous est assignée.
              </div>
            ) : hasMultiple ? (
              <select
                value={senderAntennaId}
                onChange={e => setSenderAntennaId(e.target.value)}
                style={{ ...inputStyle, cursor: 'pointer', fontWeight: 600, color: 'var(--fg-0f172a, #0F172A)' }}
              >
                {myAntennas.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name}{a.city ? ` — ${a.city}` : ''} ({a.defaultCurrency})
                  </option>
                ))}
              </select>
            ) : (
              <div style={{ ...inputStyle, background: 'var(--bg-f8fafc, #F8FAFC)', display: 'flex',
                            justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 600, color: 'var(--fg-0f172a, #0F172A)' }}>{sender?.name ?? '—'}</span>
                <span style={{ fontSize: '.72rem', fontWeight: 700, padding: '.18rem .55rem',
                               borderRadius: 99, background: 'var(--bg-eff6ff, #EFF6FF)', color: 'var(--fg-1d4ed8, #1D4ED8)' }}>
                  {sender?.defaultCurrency ?? '—'}
                </span>
              </div>
            )}

            {hasMultiple && (
              <p style={{ fontSize: '.72rem', color: 'var(--fg-94a3b8, #94A3B8)', margin: '6px 0 0' }}>
                Vous gérez {myAntennas.length} antennes — choisissez celle qui sera débitée.
              </p>
            )}
          </div>

          {/* Grille 2 colonnes : Montant envoi + Antenne destination */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.25rem' }}>
            <div>
              <label style={labelStyle}>
                MONTANT D&apos;ENVOI <span style={{ color: 'var(--fg-ef4444, #EF4444)' }}>*</span>
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type="number" min="0.01" step="0.01"
                  value={sendAmt}
                  onChange={e => setSendAmt(e.target.value)}
                  placeholder="0"
                  disabled={!senderAntennaId}
                  style={{ ...inputStyle, paddingRight: '2.5rem', fontWeight: 700, fontSize: '1rem' }}
                />
                <span style={{ position: 'absolute', right: '1rem', top: '50%', transform: 'translateY(-50%)',
                               color: 'var(--fg-94a3b8, #94A3B8)', fontWeight: 700, fontSize: '.85rem', pointerEvents: 'none' }}>
                  {sender ? (SYM[sender.defaultCurrency] ?? sender.defaultCurrency) : ''}
                </span>
              </div>
              {available !== null && sender && (
                <p style={{ margin: '6px 0 0', fontSize: '.75rem', fontWeight: 600,
                            color: overBalance ? 'var(--fg-dc2626, #DC2626)' : 'var(--fg-64748b, #64748B)' }}>
                  {overBalance ? 'Dépasse le solde disponible : ' : 'Solde disponible : '}
                  {available.toLocaleString(appLocale())} {SYM[sender.defaultCurrency] ?? sender.defaultCurrency}
                  {!!senderInfo?.pendingOut && senderInfo.pendingOut > 0
                    ? ` (dont ${senderInfo.pendingOut.toLocaleString(appLocale())} déjà en attente)`
                    : ''}
                </p>
              )}
            </div>

            <div>
              <label style={labelStyle}>
                ANTENNE DESTINATAIRE <span style={{ color: 'var(--fg-ef4444, #EF4444)' }}>*</span>
              </label>
              <select
                value={destId}
                onChange={e => { setDestId(e.target.value); setRecvAmt(''); }}
                disabled={!senderAntennaId}
                style={{ ...inputStyle, cursor: 'pointer', color: destId ? 'var(--fg-0f172a, #0F172A)' : 'var(--fg-94a3b8, #94A3B8)' }}
              >
                <option value="">Sélectionner…</option>
                {dests.map(d => (
                  <option key={d.id} value={d.id}>
                    {d.name}{d.city ? ` — ${d.city}` : ''} ({d.defaultCurrency})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Séparateur visuel */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '0 0 1.25rem' }}>
            <div style={{ flex: 1, height: 1, background: 'var(--bg-f1f5f9, #F1F5F9)' }} />
            <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--bg-f1f5f9, #F1F5F9)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          color: 'var(--fg-94a3b8, #94A3B8)', fontSize: '.9rem', fontWeight: 700, flexShrink: 0 }}>↓</div>
            <div style={{ flex: 1, height: 1, background: 'var(--bg-f1f5f9, #F1F5F9)' }} />
          </div>

          {/* Montant réception */}
          <div style={{ marginBottom: '1.25rem', opacity: destId ? 1 : 0.45, transition: 'opacity .2s' }}>
            <label style={labelStyle}>
              MONTANT DE RÉCEPTION <span style={{ color: 'var(--fg-ef4444, #EF4444)' }}>*</span>
              <span style={{ fontWeight: 400, color: 'var(--fg-94a3b8, #94A3B8)', marginLeft: 4 }}>(à saisir manuellement)</span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type="number" min="0.01" step="1"
                value={recvAmt}
                onChange={e => setRecvAmt(e.target.value)}
                disabled={!destId}
                placeholder="0"
                style={{ ...inputStyle, paddingRight: '3.5rem', fontWeight: 700, fontSize: '1rem',
                         background: destId ? 'var(--bg-ffffff, #fff)' : 'var(--bg-f8fafc, #F8FAFC)' }}
              />
              <span style={{ position: 'absolute', right: '1rem', top: '50%', transform: 'translateY(-50%)',
                             color: 'var(--fg-94a3b8, #94A3B8)', fontWeight: 700, fontSize: '.85rem', pointerEvents: 'none' }}>
                {dest ? (SYM[dest.defaultCurrency] ?? dest.defaultCurrency) : '—'}
              </span>
            </div>
            {dest && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                <span style={{ fontSize: '.75rem', color: 'var(--fg-64748b, #64748B)' }}>Devise de réception :</span>
                <span style={{ fontSize: '.72rem', fontWeight: 700, padding: '.18rem .55rem',
                               borderRadius: 99, background: 'var(--bg-ecfdf5, #ECFDF5)', color: 'var(--fg-065f46, #065F46)' }}>
                  {dest.defaultCurrency}
                </span>
              </div>
            )}
          </div>

          {/* Remarques */}
          <div style={{ marginBottom: '1.25rem' }}>
            <label style={labelStyle}>
              DESCRIPTION / JUSTIFICATIF{' '}
              <span style={{ fontWeight: 400, color: 'var(--fg-94a3b8, #94A3B8)' }}>(Optionnel)</span>
            </label>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Ex. : Cotisations mois de juin…"
              rows={3}
              style={{ ...inputStyle, resize: 'vertical', minHeight: 80 }}
            />
          </div>

          {/* Récapitulatif */}
          {sendAmt && recvAmt && dest && sender && +sendAmt > 0 && +recvAmt > 0 && (
            <div style={{ background: 'var(--bg-eff6ff, #EFF6FF)', border: '1px solid var(--bd-bfdbfe, #BFDBFE)', borderRadius: 12,
                          padding: '1rem', marginBottom: '1.25rem' }}>
              <p style={{ margin: '0 0 6px', fontWeight: 700, fontSize: '.85rem', color: 'var(--fg-1d4ed8, #1D4ED8)' }}>
                Récapitulatif
              </p>
              <p style={{ margin: 0, fontSize: '.875rem', color: 'var(--fg-374151, #374151)', lineHeight: 1.6 }}>
                <strong>{sender.name}</strong> enverra{' '}
                <strong style={{ color: 'var(--fg-1d4ed8, #1D4ED8)' }}>
                  {(+sendAmt).toLocaleString(appLocale())} {sender.defaultCurrency}
                </strong>
                {' '}→ <strong>{dest.name}</strong> recevra{' '}
                <strong style={{ color: 'var(--fg-1d4ed8, #1D4ED8)' }}>
                  {(+recvAmt).toLocaleString(appLocale())} {dest.defaultCurrency}
                </strong>
              </p>
              <p style={{ margin: '6px 0 0', fontSize: '.78rem', color: 'var(--fg-64748b, #64748B)' }}>
                Ce virement sera soumis à validation par l&apos;antenne destinataire.
              </p>
            </div>
          )}

          {/* Erreur */}
          {error && (
            <div style={{ background: 'var(--bg-fef2f2, #FEF2F2)', border: '1px solid var(--bd-fca5a5, #FCA5A5)', borderRadius: 10,
                          padding: '.75rem 1rem', fontSize: '.875rem', color: 'var(--fg-dc2626, #DC2626)',
                          marginBottom: '1rem' }}>
              {error}
            </div>
          )}

          {/* Boutons */}
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={() => router.back()}
              style={{ flex: 1, padding: '.875rem', borderRadius: 12, border: '1px solid var(--bd-e2e8f0, #E2E8F0)',
                       background: 'var(--bg-ffffff, #fff)', color: 'var(--fg-374151, #374151)', fontSize: '.9rem', fontWeight: 600,
                       cursor: 'pointer', fontFamily: 'inherit' }}
            >
              Annuler
            </button>
            <button
              disabled={!btnEnabled}
              onClick={handleSubmit}
              style={{ flex: 2, padding: '.875rem', borderRadius: 12, border: 'none',
                       color: '#fff', fontSize: '.9rem', fontWeight: 700,
                       fontFamily: 'inherit', cursor: btnEnabled ? 'pointer' : 'not-allowed',
                       background: btnEnabled ? '#2563EB' : 'var(--bg-93c5fd, #93C5FD)',
                       boxShadow: btnEnabled ? '0 4px 14px rgba(37,99,235,.35)' : 'none',
                       transition: 'all .15s' }}
            >
              {submitting ? 'Envoi en cours…' : 'Envoyer le virement'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}