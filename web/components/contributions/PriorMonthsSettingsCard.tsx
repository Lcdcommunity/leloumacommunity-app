// web/components/contributions/PriorMonthsSettingsCard.tsx
//
// v1.0 — 🆕 Super admin : activer ou non le paiement des mois d'avant l'inscription, et jusqu'à combien de mois.
//   Fermé par défaut : on ne change qu'après « Modifier ». Styles `pms-` isolés.
//
'use client';

import { useEffect, useState } from 'react';
import { priorMonthsApi, type PriorMonthsSettings } from '../../lib/prior-months-api';
import { MAX_PRIOR_MONTHS } from './PriorMonthsPicker';

const plural = (n: number) => `${n} mois`;

export function PriorMonthsSettingsCard() {
  const [saved, setSaved] = useState<PriorMonthsSettings | null>(null);
  const [draft, setDraft] = useState<PriorMonthsSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    priorMonthsApi.get().then((r) => { if (alive) setSaved(r); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  if (!saved) return null;

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      setSaved(await priorMonthsApi.set(draft));
      setDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  const unchanged = !!draft && draft.enabled === saved.enabled && draft.maxMonths === saved.maxMonths;
  const step = (delta: number) =>
    draft && setDraft({ ...draft, maxMonths: Math.min(MAX_PRIOR_MONTHS, Math.max(1, draft.maxMonths + delta)) });

  return (
    <div className="pms">
      <style>{CSS}</style>
      <div className="pms-head">
        <span className="pms-icon" aria-hidden="true">🗓️</span>
        <div className="pms-text">
          <strong>Mois d&apos;avant l&apos;inscription</strong>
          <span>{saved.enabled ? `Paiement facultatif, jusqu'à ${plural(saved.maxMonths)}` : 'Paiement désactivé'}</span>
        </div>
        {!draft && <button type="button" className="pms-edit" onClick={() => setDraft(saved)}>Modifier</button>}
      </div>

      {draft && (
        <div className="pms-body">
          <button type="button" role="switch" aria-checked={draft.enabled} className={`pms-switch${draft.enabled ? ' on' : ''}`}
            onClick={() => setDraft({ ...draft, enabled: !draft.enabled })}>
            <span className="pms-track" aria-hidden="true" />
            <span>Autoriser ce paiement</span>
          </button>

          {draft.enabled && (
            <div className="pms-row">
              <span>Remonter au plus</span>
              <div className="pms-stepper">
                <button type="button" aria-label="Un mois de moins" onClick={() => step(-1)} disabled={draft.maxMonths <= 1}>−</button>
                <output>{plural(draft.maxMonths)}</output>
                <button type="button" aria-label="Un mois de plus" onClick={() => step(1)} disabled={draft.maxMonths >= MAX_PRIOR_MONTHS}>+</button>
              </div>
            </div>
          )}

          <p>Ces mois ne sont jamais dus et ne créent aucun retard. Les paiements déjà enregistrés restent comptés.</p>
          {error && <p className="pms-error">{error}</p>}
          <div className="pms-actions">
            <button type="button" onClick={() => { setDraft(null); setError(null); }} disabled={busy}>Annuler</button>
            <button type="button" className="main" onClick={() => void save()} disabled={busy || unchanged}>
              {busy ? '…' : 'Enregistrer'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const CSS = `
.pms{margin:0 0 1rem;padding:.75rem .85rem;border-radius:18px;background:var(--bg-ffffff,#fff);border:1px solid var(--bd-e2e8f0,#E2E8F0);box-shadow:0 6px 20px rgba(15,23,42,.06);color:var(--fg-111827,#111827)}
.pms-head{display:flex;align-items:center;gap:.65rem}
.pms-icon{flex:0 0 36px;height:36px;border-radius:12px;display:flex;align-items:center;justify-content:center;background:var(--bg-ecfdf5,#ECFDF5)}
.pms-text{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.35}
.pms-text strong{font-size:.8rem}
.pms-text span{font-size:.74rem;color:var(--fg-64748b,#64748B)}
.pms button{font-family:inherit;font-weight:700;font-size:.76rem;min-height:36px;border-radius:11px;cursor:pointer;border:1.5px solid var(--bd-cbd5e1,#CBD5E1);background:transparent;color:inherit;padding:0 .8rem;white-space:nowrap}
.pms button:disabled{opacity:.5;cursor:not-allowed}
.pms-body{margin-top:.75rem;animation:pms-in .25s ease both}
.pms .pms-switch{display:flex;align-items:center;gap:.65rem;border:0;padding:0;width:100%;text-align:left}
.pms-track{flex-shrink:0;width:40px;height:23px;border-radius:99px;background:var(--bg-e5e7eb,#E5E7EB);position:relative;transition:background .2s}
.pms-track::after{content:'';position:absolute;top:3px;left:3px;width:17px;height:17px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s}
.pms-switch.on .pms-track{background:#059669}
.pms-switch.on .pms-track::after{transform:translateX(17px)}
.pms-row{display:flex;align-items:center;justify-content:space-between;gap:.6rem;margin-top:.7rem;font-size:.76rem;font-weight:600}
.pms-stepper{display:flex;align-items:center;gap:.45rem}
.pms .pms-stepper button{width:36px;padding:0;font-size:1rem}
.pms-stepper output{min-width:4.2rem;text-align:center;font-weight:800;font-size:.82rem}
.pms-body p{margin:.6rem 0;font-size:.74rem;line-height:1.5;color:var(--fg-64748b,#64748B)}
.pms-body p.pms-error{color:var(--fg-b91c1c,#B91C1C)}
.pms-actions{display:flex;gap:.5rem}
.pms-actions button{flex:1}
.pms .pms-actions button.main{background:#1D4ED8;border-color:#1D4ED8;color:#fff}
@keyframes pms-in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.pms-body{animation:none}}
`;
