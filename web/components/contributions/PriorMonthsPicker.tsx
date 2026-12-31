// web/components/contributions/PriorMonthsPicker.tsx
// v1.1 — 🆕 La profondeur du rattrapage suit le réglage de l'association.
//
// v1.0 — 🆕 NOUVEAU : rattrapage FACULTATIF des mois d'avant l'inscription. Un interrupteur explicite (jamais activé
//   par défaut, pour qu'on ne paie pas ces mois par erreur) puis un seul choix « à partir de quel mois ».
//   Partagé par le formulaire du membre et celui de l'admin. Le serveur applique la même règle
//   (common/utils/contribution-lateness.util.ts : ces mois ne sont jamais dus).
//
'use client';

export interface MonthRef {
  month: number; // 1..12
  year: number;
}

export const MAX_PRIOR_MONTHS = 24;

const MONTHS = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];

export const monthIndexOf = (r: MonthRef) => r.year * 12 + r.month;
export const monthFromIndex = (i: number): MonthRef => ({ month: ((i - 1) % 12) + 1, year: Math.floor((i - 1) / 12) });
export const monthLabel = (r: MonthRef) => `${MONTHS[r.month - 1]} ${r.year}`;

/**
 * Premier mois rattrapé : celui choisi, sinon (tant que rien n'est choisi) assez loin avant l'inscription pour
 * que le montant saisi s'arrête juste avant elle.
 */
export function priorStartMonth(
  start: MonthRef, picked: number | null, monthsCovered: number, maxMonths: number = MAX_PRIOR_MONTHS,
): MonthRef {
  const first = monthIndexOf(start);
  const auto = first - Math.min(maxMonths, Math.max(1, monthsCovered));
  const index = picked !== null && picked < first && picked >= first - maxMonths ? picked : auto;
  return monthFromIndex(index);
}

interface Props {
  /** Mois d'inscription du bénéficiaire. */
  start: MonthRef;
  enabled: boolean;
  onToggle: (next: boolean) => void;
  /** Premier mois rattrapé actuellement retenu. */
  value: MonthRef;
  onPick: (monthIndex: number) => void;
  /** true : on parle au membre (« votre ») ; false : on parle de quelqu'un d'autre (« son »). */
  self: boolean;
  /** Nombre de mois permis par l'association. */
  maxMonths: number;
}

export function PriorMonthsPicker({ start, enabled, onToggle, value, onPick, self, maxMonths }: Props) {
  const first = monthIndexOf(start);
  const options = Array.from({ length: maxMonths }, (_, i) => first - 1 - i);
  const whose = self ? 'votre' : 'son';

  return (
    <div className={`pmp${enabled ? ' on' : ''}`}>
      <style>{`
        .pmp{margin-top:.75rem;border:1.5px dashed rgba(5,150,105,.35);border-radius:12px;padding:.7rem .8rem;transition:background .2s,border-color .2s}
        .pmp.on{border-style:solid;border-color:#059669;background:var(--bg-ecfdf5, #ECFDF5)}
        .pmp-switch{display:flex;align-items:center;gap:.65rem;width:100%;background:none;border:0;padding:0;cursor:pointer;text-align:left;font-family:'DM Sans',sans-serif}
        .pmp-track{flex-shrink:0;width:40px;height:23px;border-radius:99px;background:var(--bg-e5e7eb, #E5E7EB);position:relative;transition:background .2s}
        .pmp-track::after{content:'';position:absolute;top:3px;left:3px;width:17px;height:17px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s}
        .pmp.on .pmp-track{background:#059669}
        .pmp.on .pmp-track::after{transform:translateX(17px)}
        .pmp-title{display:block;font-size:.78rem;font-weight:700;color:var(--fg-111827, #111827);line-height:1.35}
        .pmp-sub{display:block;font-size:.68rem;color:var(--fg-6b7280, #6B7280);line-height:1.4}
        .pmp-body{margin-top:.65rem;animation:pmpin .25s ease}
        .pmp-label{display:block;font-size:.7rem;font-weight:700;color:var(--fg-047857, #047857);margin-bottom:.3rem}
        .pmp-select{width:100%;height:46px;border-radius:12px;border:1px solid rgba(5,150,105,.3);background:var(--bg-ffffff, #fff);color:var(--fg-111827, #111827);padding:0 .8rem;font-family:'DM Sans',sans-serif;font-size:.88rem;font-weight:600}
        @keyframes pmpin{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
        @media (prefers-reduced-motion:reduce){.pmp-body{animation:none}}
      `}</style>

      <button type="button" role="switch" aria-checked={enabled} className="pmp-switch" onClick={() => onToggle(!enabled)}>
        <span className="pmp-track" aria-hidden="true" />
        <span>
          <span className="pmp-title">Payer des mois d&apos;avant {whose} inscription</span>
          <span className="pmp-sub">Facultatif : avant {monthLabel(start)}, aucun mois n&apos;est dû.</span>
        </span>
      </button>

      {enabled && (
        <div className="pmp-body">
          <label className="pmp-label" htmlFor="pmp-month">À partir de quel mois ?</label>
          <select id="pmp-month" className="pmp-select" value={monthIndexOf(value)} onChange={(e) => onPick(Number(e.target.value))}>
            {options.map((i) => (
              <option key={i} value={i}>{monthLabel(monthFromIndex(i))}</option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
