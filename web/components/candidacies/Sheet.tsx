// web/components/candidacies/Sheet.tsx
//
// v1.0 — 🆕 Panneau (feuille en bas sur mobile, centré sur grand écran), rendu dans <body>.
//
'use client';

import { ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';

export function Sheet({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="cds-overlay" onClick={onClose}>
      <style>{CSS}</style>
      <div className="cds-box" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="cds-head">
          <div>
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="cds-close" onClick={onClose} aria-label="Fermer">✕</button>
        </div>
        <div className="cds-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

const CSS = `
.cds-overlay{position:fixed;inset:0;z-index:1200;background:rgba(2,6,23,.55);display:flex;align-items:flex-end;justify-content:center}
.cds-box{width:100%;max-width:560px;max-height:90vh;max-height:90dvh;display:flex;flex-direction:column;background:var(--bg-ffffff,#fff);color:var(--fg-0f172a,#0F172A);border-radius:22px 22px 0 0;box-shadow:0 -10px 40px rgba(15,23,42,.25);animation:cds-up .25s ease}
.cds-head{display:flex;align-items:flex-start;justify-content:space-between;gap:.75rem;padding:1rem 1.1rem .75rem;border-bottom:1px solid var(--bd-e2e8f0,#E2E8F0)}
.cds-head h3{margin:0;font-size:1rem}
.cds-head p{margin:.2rem 0 0;font-size:.76rem;color:var(--fg-64748b,#64748B)}
.cds-close{border:none;background:var(--bg-f1f5f9,#F1F5F9);color:inherit;width:34px;height:34px;border-radius:11px;cursor:pointer;flex:0 0 34px}
.cds-body{overflow-y:auto;padding:.9rem 1.1rem calc(1.1rem + env(safe-area-inset-bottom))}
@media (min-width:640px){.cds-overlay{align-items:center;padding:1rem}.cds-box{border-radius:22px}}
@keyframes cds-up{from{transform:translateY(24px);opacity:0}to{transform:none;opacity:1}}
@media (prefers-reduced-motion:reduce){.cds-box{animation:none}}
`;
