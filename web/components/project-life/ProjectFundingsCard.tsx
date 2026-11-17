// web/components/project-life/ProjectFundingsCard.tsx
//
// v1.1 — 🆕 AJOUT : COMPTABILISATION dans la caisse de l'antenne (case « comptabiliser », bouton « Comptabiliser » / « Retirer de la
//   caisse », badge « En caisse »). Visible seulement si le réglage est actif, que le type de financeur n'est pas exclu et que
//   l'utilisateur a le droit (bureau ou admin chargé des cotisations). Sans case cochée : suivi informatif comme avant.
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : FINANCEURS et FONDS COLLECTÉS — couverture du budget (reçu /
//   promis / reste à financer). Les membres ne voient que le RÉSUMÉ agrégé ; les administrateurs (`canManage`)
//   saisissent les financements (reçus ou promis), encaissent une promesse, modifient, suppriment.
//   Suivi informatif par défaut ; un fonds reçu peut être comptabilisé dans la caisse de l'antenne (option).
//
'use client';

import { useState } from 'react';
import { projectLifeApi, type FunderType, type Funding, type FundingStatus } from '../../lib/project-life-api';
import { formatCurrency, formatDate } from '../../lib/format';
import { Bar, errMsg, LifeStyles, useLoad } from './life-ui';

const TYPES: Record<FunderType, string> = {
  MEMBERS: 'Membres',
  ANTENNA: 'Antenne',
  PARTNER: 'Partenaire',
  DONOR: 'Donateur',
  GRANT: 'Subvention',
  OTHER: 'Autre',
};

export function ProjectFundingsCard({
  projectId,
  onChanged,
}: {
  projectId: string;
  onChanged?: () => void;
}) {
  const { data, error, reload } = useLoad(() => projectLifeApi.fundings(projectId), projectId);
  const [name, setName] = useState('');
  const [type, setType] = useState<FunderType>('DONOR');
  const [amount, setAmount] = useState('');
  const [status, setStatus] = useState<FundingStatus>('RECEIVED');
  const [note, setNote] = useState('');
  const [postChoice, setPostChoice] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const run = (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setActionError(null);
    void fn()
      .then(() => { after?.(); reload(); onChanged?.(); })
      .catch((e: unknown) => setActionError(errMsg(e)))
      .finally(() => setBusy(false));
  };

  const ledger = data?.ledger ?? null;
  const canPostType = (t: FunderType) => !!ledger && ledger.enabled && ledger.canPost && ledger.hasAntenna && !ledger.excludedTypes.includes(t);
  const wantsPost = postChoice ?? ledger?.defaultChecked ?? false;

  const add = () => {
    if (!name.trim()) { setActionError('Indiquez le nom du financeur.'); return; }
    if (!(Number(amount) > 0)) { setActionError('Le montant doit être positif.'); return; }
    run(
      () =>
        projectLifeApi.createFunding(projectId, {
          funderName: name.trim(),
          funderType: type,
          amount: Number(amount),
          status,
          note: note.trim() || null,
          postToLedger: status === 'RECEIVED' && canPostType(type) && wantsPost ? true : undefined,
        }),
      () => { setName(''); setAmount(''); setNote(''); },
    );
  };

  if (error && !data) return <div className="plf-card plf-muted"><LifeStyles />{error}</div>;
  if (!data) return <div className="plf-card plf-muted"><LifeStyles />Chargement des financements…</div>;

  const s = data.summary;
  const cur = s.currency;

  return (
    <div className="plf-card">
      <LifeStyles />
      <div className="plf-head">
        <span className="plf-title">Financeurs &amp; fonds collectés</span>
        {s.coveragePercent !== null && (
          <span className="plf-chip" style={{ color: s.coveragePercent >= 100 ? '#059669' : '#2563EB', background: 'rgba(37,99,235,.10)' }}>
            {s.coveragePercent} % du budget financé
          </span>
        )}
      </div>

      {s.coveragePercent !== null && (
        <div style={{ display: 'grid', gap: '.3rem' }}>
          <Bar percent={s.coveragePercent} color="#059669" />
          {s.coverageWithPledgesPercent !== null && s.pledged > 0 && (
            <div className="plf-row-sub">{s.coverageWithPledgesPercent} % si toutes les promesses sont tenues</div>
          )}
        </div>
      )}

      <div className="plf-kpis">
        <div className="plf-kpi"><span>Fonds reçus</span><b>{formatCurrency(s.received, cur)}</b></div>
        <div className="plf-kpi"><span>Promesses</span><b>{formatCurrency(s.pledged, cur)}</b></div>
        <div className="plf-kpi">
          <span>{s.gap !== null && s.gap < 0 ? 'Excédent' : 'Reste à financer'}</span>
          <b>{s.gap === null ? '—' : formatCurrency(Math.abs(s.gap), cur)}</b>
        </div>
      </div>

      {!data.canManage && <div className="plf-note">Le détail des financeurs est réservé à l&apos;équipe de gestion de l&apos;association.</div>}

      {data.canManage && (
        <>
          {data.items.length === 0 && <div className="plf-muted">Aucun financement enregistré.</div>}
          <div className="plf-list">
            {data.items.map((f: Funding) => (
              <div key={f.id} className="plf-row" style={{ borderLeft: `4px solid ${f.status === 'RECEIVED' ? '#059669' : '#D97706'}` }}>
                <div className="plf-row-main">
                  <div className="plf-row-title">{f.funderName}</div>
                  <div className="plf-row-sub">
                    {TYPES[f.funderType]} · {f.status === 'RECEIVED' ? `reçu le ${formatDate(f.receivedAt ?? f.createdAt)}` : f.expectedAt ? `promis pour le ${formatDate(f.expectedAt)}` : 'promesse'}
                    {f.note ? ` · ${f.note}` : ''}
                    {f.ledgerPosted && <span className="plf-chip" style={{ marginLeft: '.4rem', color: '#2563EB', background: 'rgba(37,99,235,.10)' }}>En caisse</span>}
                  </div>
                </div>
                <b style={{ fontFamily: "'DM Mono',monospace", fontSize: '.84rem' }}>{formatCurrency(f.amount, f.currency)}</b>
                <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
                  {f.status === 'PLEDGED' && (
                    <button
                      type="button"
                      className="plf-btn good"
                      disabled={busy}
                      onClick={() => {
                        const post = canPostType(f.funderType) && window.confirm('Comptabiliser aussi ce fonds dans la caisse de l’antenne ?\n\nOK = oui (le solde de l’antenne augmente) · Annuler = encaisser sans comptabiliser.');
                        run(() => projectLifeApi.receiveFunding(f.id, { postToLedger: post || undefined }));
                      }}
                    >
                      Encaisser
                    </button>
                  )}
                  {f.status === 'RECEIVED' && !f.ledgerPosted && canPostType(f.funderType) && (
                    <button
                      type="button"
                      className="plf-btn"
                      disabled={busy}
                      onClick={() => { if (window.confirm(`Comptabiliser ${formatCurrency(f.amount, f.currency)} dans la caisse de l’antenne ?`)) run(() => projectLifeApi.updateFunding(f.id, { postToLedger: true })); }}
                    >
                      Comptabiliser
                    </button>
                  )}
                  {f.ledgerPosted && ledger?.canPost && (
                    <button
                      type="button"
                      className="plf-btn"
                      disabled={busy}
                      onClick={() => { if (window.confirm('Retirer ce fonds de la caisse ? Le financement reste enregistré.')) run(() => projectLifeApi.updateFunding(f.id, { postToLedger: false })); }}
                    >
                      Retirer de la caisse
                    </button>
                  )}
                  <button
                    type="button"
                    className="plf-btn bad"
                    disabled={busy}
                    onClick={() => { if (window.confirm(`Supprimer le financement de « ${f.funderName} » ?${f.ledgerPosted ? '\nSon écriture de caisse sera retirée.' : ''}`)) run(() => projectLifeApi.deleteFunding(f.id)); }}
                  >
                    Supprimer
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="plf-form">
            <div className="plf-grid2">
              <label className="plf-label">Financeur
                <input className="plf-input" placeholder="Ex. Diaspora de Paris" maxLength={160} value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="plf-label">Type
                <select className="plf-input" value={type} onChange={(e) => setType(e.target.value as FunderType)}>
                  {(Object.keys(TYPES) as FunderType[]).map((k) => <option key={k} value={k}>{TYPES[k]}</option>)}
                </select>
              </label>
              <label className="plf-label">Montant ({cur})
                <input className="plf-input" inputMode="decimal" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </label>
              <label className="plf-label">Statut
                <select className="plf-input" value={status} onChange={(e) => setStatus(e.target.value as FundingStatus)}>
                  <option value="RECEIVED">Reçu</option>
                  <option value="PLEDGED">Promesse</option>
                </select>
              </label>
            </div>
            <label className="plf-label">Note (facultatif)
              <input className="plf-input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            {status === 'RECEIVED' && canPostType(type) && (
              <label style={{ display: 'flex', gap: '.5rem', alignItems: 'center', fontSize: '.8rem', fontWeight: 600 }}>
                <input type="checkbox" checked={wantsPost} onChange={(e) => setPostChoice(e.target.checked)} />
                Comptabiliser dans la caisse de l&apos;antenne (le solde augmente)
              </label>
            )}
            <div><button type="button" className="plf-btn primary" disabled={busy} onClick={add}>+ Ajouter le financement</button></div>
          </div>
          <div className="plf-note">
            {ledger?.enabled && ledger.canPost && ledger.hasAntenna
              ? 'Par défaut, un financement est un suivi informatif. Comptabilisé, il crée un don dans la caisse de l’antenne du projet (solde augmenté). Les fonds « Antenne » ne sont jamais comptabilisés : l’argent vient déjà de la caisse.'
              : 'Suivi informatif : un financement ne modifie pas les soldes comptables des antennes.'}
          </div>
        </>
      )}
      {actionError && <div className="plf-err">{actionError}</div>}
    </div>
  );
}
