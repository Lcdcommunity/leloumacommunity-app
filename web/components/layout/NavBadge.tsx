// web/components/layout/NavBadge.tsx
// v1.0 — 🆕 NOUVEAU : pastille chiffrée. Rouge = à traiter ; grise = pour information. Rien si 0.
'use client';

import type { BadgeTone } from '../../lib/nav-badges';

type Props = { count: number; tone?: BadgeTone; floating?: boolean };

export function NavBadge({ count, tone = 'action', floating = false }: Props) {
  if (count <= 0) return null;
  const label = tone === 'action' ? `${count} à traiter` : `${count} en attente, pour information`;
  return (
    <span
      className={`nb-badge nb-${tone}${floating ? ' nb-floating' : ''}`}
      role="status"
      aria-label={label}
      title={label}
    >
      <style>{`
        .nb-badge {
          display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
          min-width: 18px; height: 18px; padding: 0 5px; margin-left: auto; border-radius: 999px;
          font-family: 'DM Sans', sans-serif; font-size: 0.66rem; font-weight: 800; line-height: 1;
          color: #FFFFFF; animation: nb-pop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
        }
        .nb-action { background: #DC2626; box-shadow: 0 2px 8px rgba(220,38,38,0.35); }
        .nb-info   { background: #64748B; }
        .nb-floating {
          position: absolute; top: -5px; right: -7px; margin: 0; min-width: 16px; height: 16px;
          font-size: 0.6rem; border: 1.5px solid #FFFFFF; box-sizing: content-box; pointer-events: none;
        }
        @keyframes nb-pop { from { transform: scale(0.4); opacity: 0; } to { transform: scale(1); opacity: 1; } }
        @media (prefers-reduced-motion: reduce) { .nb-badge { animation: none; } }
      `}</style>
      {count > 99 ? '99+' : count}
    </span>
  );
}
