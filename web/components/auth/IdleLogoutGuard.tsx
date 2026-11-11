// web/components/auth/IdleLogoutGuard.tsx
//
// v1.1 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
//
// v1.0 — NOUVEAU : déconnexion automatique sur inactivité. Monté une seule fois
//   dans AppShell (donc uniquement sur les pages connectées, jamais sur les
//   pages publiques). Affiche une carte d'avertissement avec compte à rebours
//   avant la déconnexion ; la logique est dans hooks/useIdleTimeout.ts.
//   Remplace components/auth/AutoLogout.tsx (jamais utilisé, à supprimer).
//
'use client';

import React from 'react';
import { useIdleTimeout } from '../../hooks/useIdleTimeout';

export function IdleLogoutGuard() {
  const { warning, secondsLeft, stayLoggedIn, logoutNow } = useIdleTimeout();

  if (!warning) return null;

  const mm = Math.floor(secondsLeft / 60);
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="idle-guard-title"
      aria-describedby="idle-guard-desc"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: 'rgba(15,23,42,.55)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 400,
          background: 'var(--bg-ffffff, #fff)',
          borderRadius: 20,
          boxShadow: '0 20px 60px rgba(0,0,0,.25)',
          padding: '1.75rem 1.5rem',
          textAlign: 'center',
          fontFamily: 'DM Sans, sans-serif',
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            margin: '0 auto 14px',
            borderRadius: 16,
            background: 'var(--bg-fef3c7, #FEF3C7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <svg width="26" height="26" fill="none" viewBox="0 0 24 24" stroke="var(--fg-d97706, #D97706)" strokeWidth="2">
            <circle cx="12" cy="12" r="9" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" />
          </svg>
        </div>

        <h2 id="idle-guard-title" style={{ margin: '0 0 6px', fontSize: '1.1rem', fontWeight: 700, color: 'var(--fg-0f172a, #0F172A)' }}>
          Toujours là ?
        </h2>
        <p id="idle-guard-desc" style={{ margin: '0 0 14px', fontSize: '.88rem', color: 'var(--fg-64748b, #64748B)', lineHeight: 1.5 }}>
          Par sécurité, tu vas être déconnecté(e) pour cause d&apos;inactivité.
        </p>

        <div
          aria-live="polite"
          style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--fg-d97706, #D97706)', margin: '0 0 18px', fontVariantNumeric: 'tabular-nums' }}
        >
          {mm}:{ss}
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={logoutNow}
            style={{
              flex: 1,
              minWidth: 120,
              padding: '.75rem 1rem',
              borderRadius: 12,
              border: '1px solid var(--bd-e2e8f0, #E2E8F0)',
              background: 'var(--bg-ffffff, #fff)',
              color: 'var(--fg-475569, #475569)',
              fontWeight: 600,
              fontSize: '.88rem',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            Me déconnecter
          </button>
          <button
            type="button"
            onClick={stayLoggedIn}
            autoFocus
            style={{
              flex: 1,
              minWidth: 120,
              padding: '.75rem 1rem',
              borderRadius: 12,
              border: 'none',
              background: '#2563EB',
              color: '#fff',
              fontWeight: 700,
              fontSize: '.88rem',
              cursor: 'pointer',
              fontFamily: 'inherit',
              boxShadow: '0 4px 14px rgba(37,99,235,.35)',
            }}
          >
            Rester connecté
          </button>
        </div>
      </div>
    </div>
  );
}
