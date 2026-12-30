// web/components/elections/ElectionRulesFields.tsx
//
// v1.1 — un NOUVEAU scrutin propose par défaut « à jour de cotisation » : les membres à jour sont d'office sur la
//   liste électorale (modifiable à la création et tant que le scrutin est en brouillon).
//
// v1.0 — 🆕 NOUVEAU (vote anonyme) : champs « règles du scrutin » réutilisables (création + configuration d'un
//   brouillon) : vote blanc autorisé, quorum de participation (%), condition de cotisation (retard toléré en
//   mois). Composant autonome : styles préfixés `erf-`, aucune dépendance à la page, variables CSS thème sombre,
//   responsive. Valeurs vides = « pas de quorum » / « aucune condition » (rien n'est codé en dur).
//
'use client';

export interface RulesFormState {
  blankVoteEnabled: boolean;
  /** Saisie texte (vide = pas de quorum). */
  quorumPercent: string;
  /** 'none' = aucune condition ; sinon nombre de mois de retard toléré (0 = à jour). */
  lateMode: 'none' | 'limit';
  maxLateMonths: string;
}

export const DEFAULT_RULES: RulesFormState = {
  blankVoteEnabled: true,
  quorumPercent: '',
  lateMode: 'limit',
  maxLateMonths: '0',
};

export function rulesFromElection(e: {
  blankVoteEnabled?: boolean;
  quorumPercent?: number | null;
  maxLateMonths?: number | null;
}): RulesFormState {
  return {
    blankVoteEnabled: e.blankVoteEnabled !== false,
    quorumPercent: e.quorumPercent ? String(e.quorumPercent) : '',
    lateMode: e.maxLateMonths === null || e.maxLateMonths === undefined ? 'none' : 'limit',
    maxLateMonths: e.maxLateMonths === null || e.maxLateMonths === undefined ? '0' : String(e.maxLateMonths),
  };
}

/** Convertit l'état du formulaire en corps d'API (valeurs null explicites pour « aucune »). */
export function rulesToPayload(r: RulesFormState): {
  blankVoteEnabled: boolean;
  quorumPercent: number | null;
  maxLateMonths: number | null;
} {
  const q = parseInt(r.quorumPercent, 10);
  const m = parseInt(r.maxLateMonths, 10);
  return {
    blankVoteEnabled: r.blankVoteEnabled,
    quorumPercent: Number.isFinite(q) && q > 0 ? Math.min(100, q) : null,
    maxLateMonths: r.lateMode === 'limit' ? (Number.isFinite(m) && m >= 0 ? Math.min(60, m) : 0) : null,
  };
}

export function ElectionRulesFields({
  value,
  onChange,
  disabled = false,
}: {
  value: RulesFormState;
  onChange: (next: RulesFormState) => void;
  disabled?: boolean;
}) {
  const set = (patch: Partial<RulesFormState>) => onChange({ ...value, ...patch });
  return (
    <div className="erf-box">
      <style>{`
        .erf-box { background: var(--bg-f8fafc, #F8FAFC); border: 1px solid var(--bd-e2e8f0, #E2E8F0); border-radius: 16px; padding: 1rem; display: grid; gap: 1rem; box-shadow: 0 4px 14px rgba(15,23,42,0.05); }
        .erf-title { font-size: .72rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--fg-64748b, #64748B); }
        .erf-row { display: grid; gap: .45rem; }
        .erf-label { font-size: .85rem; font-weight: 700; color: var(--fg-0f172a, #0F172A); }
        .erf-hint { font-size: .74rem; color: var(--fg-64748b, #64748B); line-height: 1.45; }
        .erf-check { display: flex; align-items: flex-start; gap: .65rem; cursor: pointer; }
        .erf-check input { width: 18px; height: 18px; margin-top: 2px; flex: 0 0 auto; accent-color: #2563EB; }
        .erf-input, .erf-select { width: 100%; box-sizing: border-box; padding: .6rem .75rem; border-radius: 12px; border: 1.5px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-ffffff, #fff); color: var(--fg-0f172a, #0F172A); font: inherit; font-size: .9rem; }
        .erf-input:disabled, .erf-select:disabled { opacity: .6; }
        .erf-inline { display: flex; flex-wrap: wrap; gap: .6rem; align-items: center; }
        .erf-inline .erf-input { max-width: 120px; }
      `}</style>
      <div className="erf-title">Règles du scrutin</div>

      <label className="erf-check">
        <input
          type="checkbox"
          checked={value.blankVoteEnabled}
          disabled={disabled}
          onChange={e => set({ blankVoteEnabled: e.target.checked })}
        />
        <span>
          <span className="erf-label">Autoriser le vote blanc</span>
          <span className="erf-hint" style={{ display: 'block' }}>
            Le vote blanc compte dans la participation mais pas dans les suffrages exprimés.
          </span>
        </span>
      </label>

      <div className="erf-row">
        <label className="erf-label" htmlFor="erf-quorum">Quorum de participation (%)</label>
        <input
          id="erf-quorum"
          className="erf-input"
          type="number"
          min={0}
          max={100}
          inputMode="numeric"
          placeholder="Aucun"
          value={value.quorumPercent}
          disabled={disabled}
          onChange={e => set({ quorumPercent: e.target.value })}
        />
        <span className="erf-hint">Indicatif : le résultat affiche « quorum atteint / non atteint ». Laisser vide = pas de quorum.</span>
      </div>

      <div className="erf-row">
        <label className="erf-label" htmlFor="erf-late">Qui peut voter ?</label>
        <select
          id="erf-late"
          className="erf-select"
          value={value.lateMode}
          disabled={disabled}
          onChange={e => set({ lateMode: e.target.value as RulesFormState['lateMode'] })}
        >
          <option value="none">Tous les membres actifs</option>
          <option value="limit">Membres à jour de cotisation (retard toléré)</option>
        </select>
        {value.lateMode === 'limit' && (
          <div className="erf-inline">
            <input
              className="erf-input"
              type="number"
              min={0}
              max={60}
              inputMode="numeric"
              value={value.maxLateMonths}
              disabled={disabled}
              onChange={e => set({ maxLateMonths: e.target.value })}
              aria-label="Mois de retard toléré"
            />
            <span className="erf-hint">mois de retard au plus (0 = strictement à jour)</span>
          </div>
        )}
        <span className="erf-hint">Les membres non éligibles voient la raison et ne peuvent pas voter.</span>
      </div>
    </div>
  );
}
