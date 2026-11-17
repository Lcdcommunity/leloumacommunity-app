// web/components/project-life/life-ui.tsx
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : briques communes des cartes « vie du projet » (avancement,
//   journal, jalons, financeurs, vote) : styles `plf-` (cartes ombrées, jamais de <table>, thème sombre via
//   variables CSS, mobile d'abord), hook de chargement par chaîne de promesses (règle ESLint
//   `react-hooks/set-state-in-effect`) et petits composants.
//
'use client';

import { useCallback, useEffect, useState } from 'react';

export function errMsg(e: unknown, fallback = 'Action impossible.'): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

/** Chargement asynchrone + rechargement manuel, sans setState synchrone dans l'effet. */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    void load()
      .then((d) => { if (alive) { setData(d); setError(null); } })
      .catch((e: unknown) => { if (alive) setError(errMsg(e, 'Chargement impossible.')); });
    return () => { alive = false; };
    // `load` est recréée à chaque rendu : la clé `key` + la version pilotent le rechargement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { data, error, reload };
}

export function LifeStyles() {
  return (
    <style>{`
      .plf-card{background:var(--bg-ffffff,#fff);border:1px solid var(--bd-e2e8f0,#E2E8F0);border-radius:18px;padding:1rem;
        box-shadow:0 6px 22px rgba(15,23,42,.06);display:grid;gap:.85rem;animation:plf-in .35s cubic-bezier(.22,1,.36,1) both;min-width:0}
      .plf-muted{color:var(--fg-94a3b8,#94A3B8);font-size:.85rem;text-align:center;padding:1.1rem}
      .plf-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem}
      .plf-title{font-weight:800;font-size:.95rem;color:var(--fg-0f172a,#0F172A)}
      .plf-sec{font-size:.68rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--fg-64748b,#64748B)}
      .plf-chip{font-size:.68rem;font-weight:800;padding:.22rem .65rem;border-radius:99px;white-space:nowrap}
      .plf-note{font-size:.76rem;color:var(--fg-64748b,#64748B);line-height:1.5;background:var(--bg-f8fafc,#F8FAFC);border-radius:12px;padding:.6rem .75rem}
      .plf-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:.55rem}
      .plf-kpi{background:var(--bg-f8fafc,#F8FAFC);border:1px solid var(--bd-e2e8f0,#E2E8F0);border-radius:12px;padding:.55rem .7rem;min-width:0}
      .plf-kpi b{display:block;font-family:'DM Mono',monospace;font-size:.86rem;color:var(--fg-0f172a,#0F172A);overflow-wrap:anywhere}
      .plf-kpi span{font-size:.6rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--fg-94a3b8,#94A3B8)}
      .plf-bar{height:9px;border-radius:99px;background:var(--bg-e5e7eb,#E5E7EB);overflow:hidden}
      .plf-bar>i{display:block;height:100%;border-radius:99px;transition:width .9s cubic-bezier(.22,1,.36,1)}
      .plf-list{display:grid;gap:.55rem}
      .plf-row{display:flex;flex-wrap:wrap;align-items:center;gap:.5rem .75rem;border:1px solid var(--bd-e2e8f0,#E2E8F0);border-radius:14px;
        padding:.65rem .8rem;background:var(--bg-ffffff,#fff);box-shadow:0 2px 10px rgba(15,23,42,.04)}
      .plf-row-main{flex:1 1 170px;min-width:0}
      .plf-row-title{font-weight:700;font-size:.85rem;color:var(--fg-0f172a,#0F172A);overflow-wrap:anywhere}
      .plf-row-sub{font-size:.72rem;color:var(--fg-64748b,#64748B);overflow-wrap:anywhere}
      .plf-btn{font:inherit;font-size:.76rem;font-weight:700;border-radius:10px;padding:.5rem .85rem;border:1px solid var(--bd-e2e8f0,#E2E8F0);
        background:var(--bg-ffffff,#fff);color:var(--fg-0f172a,#0F172A);cursor:pointer;box-shadow:0 2px 8px rgba(15,23,42,.06);
        transition:transform .15s,box-shadow .15s;min-height:38px}
      .plf-btn:active{transform:scale(.97)}
      .plf-btn:disabled{opacity:.55;cursor:not-allowed}
      .plf-btn.primary{background:#2563EB;border-color:#2563EB;color:#fff}
      .plf-btn.good{background:#059669;border-color:#059669;color:#fff}
      .plf-btn.bad{color:#DC2626}
      .plf-input{width:100%;box-sizing:border-box;padding:.6rem .75rem;border-radius:10px;border:1.5px solid var(--bd-e2e8f0,#E2E8F0);
        background:var(--bg-ffffff,#fff);color:var(--fg-0f172a,#0F172A);font:inherit;font-size:.86rem}
      .plf-input:focus{outline:none;border-color:#2563EB;box-shadow:0 0 0 3px rgba(37,99,235,.15)}
      textarea.plf-input{min-height:84px;resize:vertical}
      .plf-form{display:grid;gap:.6rem;border:1px dashed var(--bd-cbd5e1,#CBD5E1);border-radius:14px;padding:.8rem;background:var(--bg-f8fafc,#F8FAFC)}
      .plf-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.6rem}
      .plf-label{font-size:.68rem;font-weight:800;color:var(--fg-64748b,#64748B);display:grid;gap:.25rem}
      .plf-err{color:#DC2626;font-size:.78rem;font-weight:600}
      .plf-ok{color:#059669;font-size:.78rem;font-weight:600}
      .plf-tabs{display:flex;gap:.4rem;overflow-x:auto;padding-bottom:.2rem;scrollbar-width:none}
      .plf-tabs::-webkit-scrollbar{display:none}
      .plf-tab{font:inherit;font-size:.78rem;font-weight:800;border:1px solid var(--bd-e2e8f0,#E2E8F0);background:var(--bg-ffffff,#fff);
        color:var(--fg-64748b,#64748B);border-radius:99px;padding:.5rem .95rem;cursor:pointer;white-space:nowrap;min-height:38px}
      .plf-tab[aria-selected="true"]{background:#0F172A;border-color:#0F172A;color:#fff;box-shadow:0 4px 14px rgba(15,23,42,.22)}
      .plf-photos{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:.45rem}
      .plf-photos img{width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:12px;border:1px solid var(--bd-e2e8f0,#E2E8F0);display:block}
      @keyframes plf-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
      @media(prefers-reduced-motion:reduce){.plf-card{animation:none!important}.plf-bar>i{transition:none!important}}
    `}</style>
  );
}

export function Bar({ percent, color = '#2563EB' }: { percent: number; color?: string }) {
  const w = Math.max(0, Math.min(100, percent));
  return (
    <div className="plf-bar" role="progressbar" aria-valuenow={Math.round(w)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${w}%`, background: color }} />
    </div>
  );
}

/** Anneau d'avancement (SVG) : lisible sur mobile, animé. */
export function Ring({ percent, size = 92 }: { percent: number | null; size?: number }) {
  const r = (size - 12) / 2;
  const c = 2 * Math.PI * r;
  const p = percent === null ? 0 : Math.max(0, Math.min(100, percent));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={percent === null ? 'Avancement non renseigné' : `Avancement ${p} %`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--bd-e2e8f0,#E2E8F0)" strokeWidth="9" />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p >= 100 ? '#059669' : '#2563EB'} strokeWidth="9" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c - (c * p) / 100} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset .9s cubic-bezier(.22,1,.36,1)' }}
      />
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" fontFamily="'DM Mono',monospace" fontWeight="800" fontSize={size * 0.24} fill="var(--fg-0f172a,#0F172A)">
        {percent === null ? '—' : `${p}%`}
      </text>
    </svg>
  );
}
