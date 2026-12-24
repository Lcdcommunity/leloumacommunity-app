// web/components/pending-accounts/PendingReminderCard.tsx
//
// v1.0 — 🆕 NOUVEAU : réglage du rappel e-mail des comptes en attente. Une ligne de résumé ; les champs ne
//   s'ouvrent qu'après « Modifier ».
//
'use client';

import { useEffect, useState } from 'react';
import { pendingReminderApi, type PendingReminderSettings } from '../../lib/pending-reminder-api';

const plural = (n: number) => `${n} jour${n > 1 ? 's' : ''}`;
const clamp = (value: string) => Math.min(60, Math.max(1, Math.round(Number(value)) || 1));

export function PendingReminderCard({ onSaved }: { onSaved?: () => void }) {
  const [saved, setSaved] = useState<PendingReminderSettings | null>(null);
  const [smtp, setSmtp] = useState(true);
  const [draft, setDraft] = useState<{ enabled: boolean; delayDays: string; repeatDays: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let mounted = true;
    pendingReminderApi
      .load()
      .then((view) => {
        if (!mounted) return;
        setSaved(view.settings);
        setSmtp(view.smtpConfigured);
      })
      .catch(() => undefined); // serveur pas encore à jour : la carte reste masquée
    return () => { mounted = false; };
  }, []);

  if (!saved) return null;

  const edit = () => {
    setMessage(null);
    setDraft({ enabled: saved.enabled, delayDays: String(saved.delayDays), repeatDays: String(saved.repeatDays) });
  };

  const save = () => {
    if (!draft) return;
    setBusy(true);
    setMessage(null);
    pendingReminderApi
      .save({ enabled: draft.enabled, delayDays: clamp(draft.delayDays), repeatDays: clamp(draft.repeatDays) })
      .then((view) => {
        setSaved(view.settings);
        setDraft(null);
        setMessage({ ok: true, text: 'Réglage enregistré.' });
        onSaved?.();
      })
      .catch((e: Error) => setMessage({ ok: false, text: e.message || 'Enregistrement impossible.' }))
      .finally(() => setBusy(false));
  };

  const test = () => {
    setBusy(true);
    setMessage(null);
    pendingReminderApi
      .test()
      .then((r) => setMessage(r.sent ? { ok: true, text: `E-mail de test envoyé à ${r.to}.` } : { ok: false, text: r.reason ?? 'Envoi impossible.' }))
      .catch((e: Error) => setMessage({ ok: false, text: e.message || 'Envoi impossible.' }))
      .finally(() => setBusy(false));
  };

  return (
    <section className="prc" aria-label="Rappel par e-mail">
      <style>{`
        .prc{margin-top:1rem;padding:.9rem 1.1rem;border-radius:16px;font-family:'DM Sans',sans-serif;
          background:rgb(var(--bgc-253-253-255, 253 253 255) / .95);border:1px solid rgba(220,38,38,.1);
          box-shadow:0 2px 14px rgba(15,23,42,.05);animation:prc-in .35s cubic-bezier(.22,1,.36,1)}
        .prc-head{display:flex;align-items:center;gap:.75rem}
        .prc-txt{flex:1;min-width:0}
        .prc-title{font-size:.82rem;font-weight:800;color:var(--fg-111827, #111827)}
        .prc-sub{font-size:.74rem;font-weight:600;color:var(--fg-6b7280, #6B7280);margin-top:.1rem}
        .prc-btn{height:34px;padding:0 .85rem;border-radius:9px;cursor:pointer;font-family:inherit;font-size:.75rem;font-weight:800;
          white-space:nowrap;color:var(--fg-b91c1c, #B91C1C);background:var(--bg-fef2f2, #FEF2F2);border:1.5px solid rgba(220,38,38,.18)}
        .prc-btn:disabled{opacity:.55;cursor:default}
        .prc-primary{background:#B91C1C;border-color:#B91C1C;color:#FFFFFF}
        .prc-form{margin-top:.85rem;display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.7rem;animation:prc-in .25s ease}
        .prc-check{grid-column:1/-1;display:flex;align-items:center;gap:.5rem;font-size:.78rem;font-weight:700;color:var(--fg-374151, #374151)}
        .prc-field{display:flex;flex-direction:column;gap:.3rem;font-size:.7rem;font-weight:800;color:var(--fg-6b7280, #6B7280)}
        .prc-field input{height:38px;border-radius:9px;border:1.5px solid rgba(148,163,184,.4);padding:0 .7rem;font-family:inherit;
          font-size:16px;color:var(--fg-111827, #111827);background:var(--bg-ffffff, #FFFFFF);width:100%;box-sizing:border-box}
        .prc-actions{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:.5rem}
        .prc-msg{margin-top:.65rem;font-size:.74rem;font-weight:700;color:#059669;word-break:break-word}
        .prc-msg.ko{color:var(--fg-dc2626, #DC2626)}
        @keyframes prc-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
        @media (prefers-reduced-motion: reduce){.prc,.prc-form{animation:none}}
      `}</style>

      <div className="prc-head">
        <div className="prc-txt">
          <div className="prc-title">Rappel par e-mail</div>
          <div className="prc-sub">
            {saved.enabled
              ? `Après ${plural(saved.delayDays)} d’attente, puis tous les ${plural(saved.repeatDays)}`
              : 'Désactivé'}
          </div>
        </div>
        {!draft && <button type="button" className="prc-btn" onClick={edit}>Modifier</button>}
      </div>

      {draft && (
        <div className="prc-form">
          <label className="prc-check">
            <input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} />
            Envoyer le rappel aux super admins
          </label>
          <label className="prc-field">
            Prévenir après (jours)
            <input type="number" inputMode="numeric" min={1} max={60} value={draft.delayDays} disabled={!draft.enabled}
              onChange={(e) => setDraft({ ...draft, delayDays: e.target.value })} />
          </label>
          <label className="prc-field">
            Puis tous les (jours)
            <input type="number" inputMode="numeric" min={1} max={60} value={draft.repeatDays} disabled={!draft.enabled}
              onChange={(e) => setDraft({ ...draft, repeatDays: e.target.value })} />
          </label>
          <div className="prc-actions">
            <button type="button" className="prc-btn prc-primary" onClick={save} disabled={busy}>Enregistrer</button>
            <button type="button" className="prc-btn" onClick={() => { setDraft(null); setMessage(null); }} disabled={busy}>Annuler</button>
            <button type="button" className="prc-btn" onClick={test} disabled={busy}>M’envoyer un test</button>
          </div>
        </div>
      )}

      {!smtp && <div className="prc-msg ko">L’envoi d’e-mails n’est pas configuré sur le serveur.</div>}
      {message && <div className={`prc-msg${message.ok ? '' : ' ko'}`} role="status">{message.text}</div>}
    </section>
  );
}
