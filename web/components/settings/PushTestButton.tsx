// web/components/settings/PushTestButton.tsx
//
// v1.0 — 🆕 NOUVEAU : bouton « Envoyer une notification de test » placé sous les
//   canaux de notification des pages Paramètres (membre, admin, super-admin, Grand
//   Chef). Permet de vérifier en un clic que les push arrivent sur CET appareil et,
//   sinon, d'obtenir un message clair sur la cause. Mise en forme autonome
//   (variables de thème --bg/--text/--border) pour rester lisible en mode sombre.
//
'use client';

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePushNotifications } from '../../hooks/usePushNotifications';

export function PushTestButton() {
  const { t } = useTranslation();
  const push = usePushNotifications();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  async function handleClick() {
    setBusy(true);
    setResult(null);
    setResult(await push.sendTest());
    setBusy(false);
  }

  return (
    <div style={{ marginTop: 10 }}>
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '8px 14px',
          borderRadius: 10,
          border: '1.5px solid var(--border)',
          background: 'var(--card)',
          color: 'var(--text)',
          fontSize: '0.78rem',
          fontWeight: 600,
          cursor: busy ? 'wait' : 'pointer',
          opacity: busy ? 0.7 : 1,
          maxWidth: '100%',
        }}
      >
        <span aria-hidden="true">🔔</span>
        {busy ? t('Envoi en cours…') : t('Envoyer une notification de test')}
      </button>
      {result && (
        <p
          role="status"
          style={{
            margin: '8px 0 0',
            fontSize: '0.75rem',
            fontWeight: 600,
            lineHeight: 1.4,
            color: result.ok ? 'var(--success)' : 'var(--danger)',
          }}
        >
          {result.message}
        </p>
      )}
    </div>
  );
}
