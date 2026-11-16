// web/components/project-tracking/tracking-ui.tsx
//
// v1.0 — 🆕 NOUVEAU : briques d'interface partagées du suivi de projet (cartes ombrées animées,
//   badges, barres de progression, feuille modale « bottom sheet » mobile, champ dynamique).
//   Aucune balise <table>, aucune classe utilitaire Tailwind : styles inline + classes `pt-` définies ici.
//   Couleurs en var(--…, repli) comme le reste de l'app (thème sombre dans app/theme-dark.css).
//
'use client';

import React, { useEffect } from 'react';
import { appLocale } from '../../lib/languages';
import type { FieldValues, FollowUpConfig, FollowUpField, Tone } from '../../lib/project-tracking-api';

export type TrackingRole = 'member' | 'admin' | 'super-admin';

export const trackingBase = (role: TrackingRole) => `/${role}/project-tracking`;

export const C = {
  card: 'var(--bg-ffffff, #FFFFFF)',
  soft: 'var(--bg-f8fafc, #F8FAFC)',
  softer: 'var(--bg-f1f5f9, #F1F5F9)',
  border: 'var(--bd-e2e8f0, #E2E8F0)',
  text: 'var(--fg-0f172a, #0F172A)',
  muted: 'var(--fg-64748b, #64748B)',
  faint: 'var(--fg-94a3b8, #94A3B8)',
  green: 'var(--fg-059669, #059669)',
  greenBg: 'var(--bg-ecfdf5, #ECFDF5)',
  greenBd: 'var(--bd-a7f3d0, #A7F3D0)',
  amber: 'var(--fg-b45309, #B45309)',
  amberBg: 'var(--bg-fffbeb, #FFFBEB)',
  amberBd: 'var(--bd-fcd34d, #FCD34D)',
  red: 'var(--fg-dc2626, #DC2626)',
  redBg: 'var(--bg-fef2f2, #FEF2F2)',
  redBd: 'var(--bd-fca5a5, #FCA5A5)',
  blue: 'var(--fg-2563eb, #2563EB)',
  blueBg: 'var(--bg-eff6ff, #EFF6FF)',
  blueBd: 'var(--bd-bfdbfe, #BFDBFE)',
} as const;

export const TONE_STYLE: Record<Tone | 'none', { color: string; bg: string; bd: string; bar: string }> = {
  good: { color: C.green, bg: C.greenBg, bd: C.greenBd, bar: '#10B981' },
  warn: { color: C.amber, bg: C.amberBg, bd: C.amberBd, bar: '#F59E0B' },
  bad: { color: C.red, bg: C.redBg, bd: C.redBd, bar: '#EF4444' },
  none: { color: C.muted, bg: C.softer, bd: C.border, bar: '#94A3B8' },
};

export const inputStyle: React.CSSProperties = {
  width: '100%',
  border: `1px solid ${C.border}`,
  borderRadius: 12,
  padding: '.72rem .9rem',
  fontSize: '.92rem',
  color: C.text,
  background: C.card,
  fontFamily: 'inherit',
  outline: 'none',
  boxSizing: 'border-box',
};

export const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '.7rem',
  fontWeight: 800,
  letterSpacing: '.07em',
  textTransform: 'uppercase',
  color: C.muted,
  marginBottom: '.32rem',
};

export const btnPrimary: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '.4rem',
  border: 'none', borderRadius: 12, padding: '.72rem 1.1rem', minHeight: 44,
  fontWeight: 800, fontSize: '.9rem', color: '#fff', cursor: 'pointer', fontFamily: 'inherit',
  background: 'linear-gradient(135deg,#059669,#10B981)', boxShadow: '0 6px 16px rgba(16,185,129,.28)',
  textDecoration: 'none',
};

export const btnGhost: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '.4rem',
  border: `1px solid ${C.border}`, borderRadius: 12, padding: '.7rem 1rem', minHeight: 44,
  fontWeight: 700, fontSize: '.88rem', color: C.text, cursor: 'pointer', fontFamily: 'inherit',
  background: C.card, textDecoration: 'none',
};

export const btnDanger: React.CSSProperties = {
  ...btnGhost, color: C.red, borderColor: C.redBd, background: C.redBg,
};

export function fmtDay(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(appLocale(), { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Valeur `YYYY-MM-DD` pour un <input type="date">. */
export function toDayInput(value: string | Date | null | undefined): string {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

export function todayInput(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Titre d'une carte de fiche, d'après titleFieldKeys (sinon les deux premiers champs renseignés). */
export function recordTitle(config: FollowUpConfig, info: FieldValues, fallback = 'Fiche'): string {
  const keys = config.titleFieldKeys?.length ? config.titleFieldKeys : config.infoFields.slice(0, 2).map((f) => f.key);
  const parts = keys.map((k) => (info[k] === undefined ? '' : String(info[k]))).filter(Boolean);
  return parts.join(' · ') || fallback;
}

export function optionLabel(field: FollowUpField | undefined, value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  if (field?.type === 'select') return field.options?.find((o) => o.value === value)?.label ?? String(value);
  if (field?.type === 'date') return fmtDay(String(value));
  return String(value);
}

export function stateOption(config: FollowUpConfig, value: string | null) {
  const f = config.entryFields.find((x) => x.key === config.primaryEntryFieldKey);
  const opt = f?.options?.find((o) => o.value === value);
  return { label: opt?.label ?? (value ?? ''), tone: (opt?.tone ?? null) as Tone | null };
}

// ─── Styles globaux du module (préfixe pt-) ──────────────────────────────────

export function TrackingStyles() {
  return (
    <style>{`
      .pt-wrap{max-width:1100px;margin:0 auto;display:grid;gap:1rem;width:100%}
      .pt-grid{display:grid;gap:.9rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr))}
      .pt-stats{display:grid;gap:.7rem;grid-template-columns:repeat(2,minmax(0,1fr))}
      @media(min-width:760px){.pt-stats{grid-template-columns:repeat(4,minmax(0,1fr))}}
      .pt-card{background:${C.card};border:1px solid ${C.border};border-radius:18px;padding:1rem;
        box-shadow:0 1px 2px rgba(15,23,42,.04),0 8px 24px rgba(15,23,42,.06);
        animation:pt-in .5s cubic-bezier(.22,1,.36,1) both;animation-delay:var(--d,0ms);min-width:0}
      .pt-lift{transition:transform .22s cubic-bezier(.22,1,.36,1),box-shadow .22s;cursor:pointer;text-decoration:none;color:inherit;display:block}
      .pt-lift:hover,.pt-lift:focus-visible{transform:translateY(-3px);box-shadow:0 2px 4px rgba(15,23,42,.05),0 16px 34px rgba(15,23,42,.12);outline:none}
      .pt-lift:active{transform:scale(.985)}
      .pt-bar{height:8px;border-radius:99px;background:${C.softer};overflow:hidden}
      .pt-bar>i{display:block;height:100%;border-radius:99px;width:var(--w,0%);transform-origin:left;animation:pt-grow .9s cubic-bezier(.22,1,.36,1) both}
      .pt-row{display:flex;gap:.6rem;align-items:center;flex-wrap:wrap}
      .pt-between{display:flex;gap:.6rem;align-items:flex-start;justify-content:space-between}
      .pt-chips{display:flex;gap:.45rem;overflow-x:auto;padding-bottom:.2rem;scrollbar-width:none;-webkit-overflow-scrolling:touch}
      .pt-chips::-webkit-scrollbar{display:none}
      .pt-chip{flex:0 0 auto;border:1px solid ${C.border};background:${C.card};color:${C.muted};border-radius:99px;
        padding:.45rem .85rem;font-size:.8rem;font-weight:700;cursor:pointer;font-family:inherit;min-height:36px;transition:all .18s}
      .pt-chip[aria-pressed="true"]{background:#059669;border-color:#059669;color:#fff;box-shadow:0 4px 12px rgba(5,150,105,.3)}
      .pt-skel{border-radius:14px;background:linear-gradient(90deg,${C.softer} 25%,${C.soft} 37%,${C.softer} 63%);background-size:400% 100%;animation:pt-shimmer 1.4s ease infinite}
      .pt-overlay{position:fixed;inset:0;z-index:1000;background:rgba(15,23,42,.5);backdrop-filter:blur(3px);
        display:flex;align-items:flex-end;justify-content:center;animation:pt-fade .2s both}
      .pt-sheet{background:${C.card};width:100%;max-width:560px;max-height:92dvh;overflow:auto;overscroll-behavior:contain;
        border-radius:22px 22px 0 0;padding:1.1rem 1.1rem calc(1.2rem + env(safe-area-inset-bottom));
        box-shadow:0 -12px 40px rgba(15,23,42,.25);animation:pt-sheet .32s cubic-bezier(.22,1,.36,1) both}
      @media(min-width:640px){.pt-overlay{align-items:center;padding:1rem}.pt-sheet{border-radius:22px}}
      .pt-form{display:grid;gap:.85rem}
      .pt-2col{display:grid;gap:.85rem;grid-template-columns:1fr}
      @media(min-width:520px){.pt-2col{grid-template-columns:1fr 1fr}}
      .pt-rail{position:relative;display:grid;gap:.75rem;padding-left:1.5rem}
      .pt-rail::before{content:"";position:absolute;left:.55rem;top:.4rem;bottom:.4rem;width:2px;background:${C.border};border-radius:2px}
      .pt-dot{position:absolute;left:-1.5rem;top:1.05rem;width:1.15rem;height:1.15rem;border-radius:50%;border:3px solid ${C.card};
        box-shadow:0 0 0 2px var(--dot,#94A3B8);background:var(--dot,#94A3B8)}
      .pt-pulse{animation:pt-pulse 1.8s ease-in-out infinite}
      .pt-clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
      .pt-card input:focus,.pt-card select:focus,.pt-card textarea:focus,.pt-sheet input:focus,.pt-sheet select:focus,.pt-sheet textarea:focus{
        border-color:#10B981!important;box-shadow:0 0 0 3px rgba(16,185,129,.18)}
      @keyframes pt-in{from{opacity:0;transform:translateY(14px) scale(.985)}to{opacity:1;transform:none}}
      @keyframes pt-grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
      @keyframes pt-fade{from{opacity:0}to{opacity:1}}
      @keyframes pt-sheet{from{transform:translateY(40px);opacity:0}to{transform:none;opacity:1}}
      @keyframes pt-shimmer{0%{background-position:100% 50%}100%{background-position:0 50%}}
      @keyframes pt-pulse{0%,100%{box-shadow:0 0 0 2px var(--dot,#94A3B8)}50%{box-shadow:0 0 0 6px transparent}}
      @media(prefers-reduced-motion:reduce){.pt-card,.pt-bar>i,.pt-overlay,.pt-sheet,.pt-skel,.pt-pulse{animation:none!important}.pt-lift{transition:none}}
    `}</style>
  );
}

// ─── Petites briques ─────────────────────────────────────────────────────────

export function Badge({ tone = 'none', children }: { tone?: Tone | 'none'; children: React.ReactNode }) {
  const t = TONE_STYLE[tone];
  return (
    <span
      style={{
        display: 'inline-flex', alignItems: 'center', gap: '.3rem', padding: '.22rem .6rem', borderRadius: 99,
        fontSize: '.72rem', fontWeight: 800, color: t.color, background: t.bg, border: `1px solid ${t.bd}`,
        whiteSpace: 'nowrap', maxWidth: '100%',
      }}
    >
      {children}
    </span>
  );
}

export function Bar({ value, max, tone = 'good' }: { value: number; max: number; tone?: Tone | 'none' }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
  return (
    <div className="pt-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ ['--w' as string]: `${pct}%`, background: TONE_STYLE[tone].bar }} />
    </div>
  );
}

export function StatCard({
  label, value, hint, tone = 'none', delay = 0,
}: { label: string; value: React.ReactNode; hint?: string; tone?: Tone | 'none'; delay?: number }) {
  const t = TONE_STYLE[tone];
  return (
    <div className="pt-card" style={{ ['--d' as string]: `${delay}ms`, padding: '.9rem 1rem' }}>
      <div style={{ fontSize: '.66rem', fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: C.muted }}>{label}</div>
      <div style={{ fontSize: '1.7rem', fontWeight: 900, lineHeight: 1.15, color: tone === 'none' ? C.text : t.color, marginTop: '.2rem' }}>{value}</div>
      {hint ? <div style={{ fontSize: '.72rem', color: C.faint, marginTop: '.15rem' }}>{hint}</div> : null}
    </div>
  );
}

export function SkeletonList({ count = 3, height = 110 }: { count?: number; height?: number }) {
  return (
    <div className="pt-grid" aria-busy="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="pt-skel" style={{ height }} />
      ))}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="pt-card" style={{ borderColor: C.redBd, background: C.redBg, color: C.red }}>
      <div style={{ fontWeight: 800, marginBottom: '.25rem' }}>Une erreur est survenue</div>
      <div style={{ fontSize: '.86rem', overflowWrap: 'anywhere' }}>{message}</div>
      {onRetry ? <button type="button" onClick={onRetry} style={{ ...btnGhost, marginTop: '.7rem' }}>Réessayer</button> : null}
    </div>
  );
}

export function EmptyState({ icon = '🌱', title, text, children }: { icon?: string; title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="pt-card" style={{ textAlign: 'center', padding: '2rem 1rem' }}>
      <div style={{ fontSize: '2.4rem', lineHeight: 1 }} aria-hidden="true">{icon}</div>
      <div style={{ fontWeight: 800, color: C.text, marginTop: '.6rem' }}>{title}</div>
      {text ? <div style={{ color: C.muted, fontSize: '.86rem', marginTop: '.3rem' }}>{text}</div> : null}
      {children ? <div style={{ marginTop: '1rem', display: 'flex', justifyContent: 'center' }}>{children}</div> : null}
    </div>
  );
}

/** Feuille modale : « bottom sheet » sur mobile, boîte centrée sur grand écran. Échap / clic dehors pour fermer. */
export function Sheet({
  title, onClose, children, busy,
}: { title: string; onClose: () => void; children: React.ReactNode; busy?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose, busy]);

  return (
    <div className="pt-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="pt-sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="pt-between" style={{ marginBottom: '.9rem', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 900, color: C.text }}>{title}</h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fermer"
            style={{ ...btnGhost, minHeight: 40, width: 40, padding: 0, borderRadius: 99 }}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Champ dynamique piloté par la configuration du modèle. */
export function DynamicField({
  field, value, onChange, disabled,
}: { field: FollowUpField; value: string | number | undefined; onChange: (v: string) => void; disabled?: boolean }) {
  const id = `ptf-${field.key}`;
  const common = { id, disabled, required: field.required, style: inputStyle } as const;
  const v = value === undefined ? '' : String(value);
  return (
    <div>
      <label htmlFor={id} style={labelStyle}>
        {field.label}{field.required ? <span style={{ color: C.red }}> *</span> : null}
      </label>
      {field.type === 'textarea' ? (
        <textarea {...common} rows={3} value={v} placeholder={field.placeholder} maxLength={2000}
          onChange={(e) => onChange(e.target.value)} style={{ ...inputStyle, resize: 'vertical', minHeight: 84 }} />
      ) : field.type === 'select' ? (
        <select {...common} value={v} onChange={(e) => onChange(e.target.value)}>
          <option value="">— Choisir —</option>
          {field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : field.type === 'date' ? (
        <input {...common} type="date" value={v} onChange={(e) => onChange(e.target.value)} />
      ) : field.type === 'number' ? (
        <input {...common} type="number" inputMode="decimal" step="any" value={v} placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input {...common} type="text" value={v} placeholder={field.placeholder} maxLength={2000}
          onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

/** Retire les champs vides avant envoi (le backend traite l'absence comme « non renseigné »). */
export function cleanValues(values: Record<string, string>): FieldValues {
  const out: FieldValues = {};
  for (const [k, v] of Object.entries(values)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') out[k] = v;
  }
  return out;
}
