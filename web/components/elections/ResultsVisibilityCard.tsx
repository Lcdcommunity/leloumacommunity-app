// web/components/elections/ResultsVisibilityCard.tsx
//
// v1.0 — 🆕 « Résultats pendant le vote » : en direct ou seulement à la clôture (élections, votes de projet).
//   Fermé par défaut : on ne change qu'après « Modifier ». Styles `rvc-` isolés.
// v1.1 — élections : choix « À l'annonce » (défaut) ; les votes de projet gardent les deux premiers.
//
'use client';

import { useEffect, useState } from 'react';
import { ResultsMode, VoteScope, voteSettingsApi } from '../../lib/whatsapp-api';

const LABELS: Record<ResultsMode, string> = { LIVE: 'En direct', AFTER_CLOSE: 'À la clôture', AFTER_ANNOUNCE: 'À l’annonce' };
const HELP: Record<ResultsMode, string> = {
  LIVE: 'Les membres suivent les scores pendant le vote. Avec peu de votants, on peut deviner les choix.',
  AFTER_CLOSE: 'Les scores restent cachés tant que le vote est ouvert. Les administrateurs les voient.',
  AFTER_ANNOUNCE: 'Personne ne voit les scores avant votre annonce officielle, sauf le super admin.',
};

export function ResultsVisibilityCard({ scope }: { scope: VoteScope }) {
  const [mode, setMode] = useState<ResultsMode | null>(null);
  const [draft, setDraft] = useState<ResultsMode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    voteSettingsApi.get(scope).then((r) => { if (alive) setMode(r.mode); }).catch(() => undefined);
    return () => { alive = false; };
  }, [scope]);

  if (!mode) return null;

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      setMode((await voteSettingsApi.set(scope, draft)).mode);
      setDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rvc">
      <style>{CSS}</style>
      <div className="rvc-head">
        <span className="rvc-icon">{(draft ?? mode) === 'LIVE' ? '📊' : '🔒'}</span>
        <div className="rvc-text">
          <strong>Résultats visibles</strong>
          <span>{LABELS[mode]}</span>
        </div>
        {!draft && <button type="button" className="rvc-edit" onClick={() => setDraft(mode)}>Modifier</button>}
      </div>

      {draft && (
        <div className="rvc-body">
          <div className="rvc-choices">
            {(Object.keys(LABELS) as ResultsMode[]).filter((k) => scope === 'elections' || k !== 'AFTER_ANNOUNCE').map((key) => (
              <button key={key} type="button" aria-pressed={draft === key} className={draft === key ? 'on' : ''} onClick={() => setDraft(key)}>
                {LABELS[key]}
              </button>
            ))}
          </div>
          <p>{HELP[draft]}</p>
          {error && <p className="rvc-error">{error}</p>}
          <div className="rvc-actions">
            <button type="button" onClick={() => { setDraft(null); setError(null); }} disabled={busy}>Annuler</button>
            <button type="button" className="main" onClick={() => void save()} disabled={busy || draft === mode}>
              {busy ? '…' : 'Enregistrer'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const CSS = `
.rvc{margin:0 0 1rem;padding:.75rem .85rem;border-radius:18px;background:var(--bg-ffffff,#fff);border:1px solid var(--bd-e2e8f0,#E2E8F0);box-shadow:0 6px 20px rgba(15,23,42,.06);color:var(--fg-111827,#111827)}
.rvc-head{display:flex;align-items:center;gap:.65rem}
.rvc-icon{flex:0 0 36px;height:36px;border-radius:12px;display:flex;align-items:center;justify-content:center;background:var(--bg-eff6ff,#EFF6FF)}
.rvc-text{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.35}
.rvc-text strong{font-size:.8rem}
.rvc-text span{font-size:.74rem;color:var(--fg-64748b,#64748B)}
.rvc button{font-family:inherit;font-weight:700;font-size:.76rem;min-height:36px;border-radius:11px;cursor:pointer;border:1.5px solid var(--bd-cbd5e1,#CBD5E1);background:transparent;color:inherit;padding:0 .8rem;white-space:nowrap}
.rvc button:disabled{opacity:.5;cursor:not-allowed}
.rvc-body{margin-top:.7rem;animation:rvc-in .25s ease both}
.rvc-choices,.rvc-actions{display:flex;gap:.5rem}
.rvc-choices button,.rvc-actions button{flex:1}
.rvc .rvc-choices{gap:.35rem}
.rvc .rvc-choices button{min-width:0;padding:0 .25rem;font-size:.72rem}
.rvc button.on,.rvc button.main{background:#1D4ED8;border-color:#1D4ED8;color:#fff}
.rvc-body p{margin:.55rem 0;font-size:.74rem;line-height:1.5;color:var(--fg-64748b,#64748B)}
.rvc-body p.rvc-error{color:var(--fg-b91c1c,#B91C1C)}
@keyframes rvc-in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
`;
