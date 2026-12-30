// web/components/accounts/TemporaryPasswordButton.tsx
//
// v1.1 — proposé pour TOUS les membres (avec ou sans e-mail) ; libellé « Réinitialiser le mot de passe ».
//
// v1.0 — 🆕 « Mot de passe provisoire » : un administrateur dépanne un membre. Le mot de passe est
//   montré une seule fois, à copier ou envoyer par WhatsApp ; le membre choisit le sien à la connexion.
//   Fenêtre en portail (au-dessus des fiches), feuille en bas d'écran sur mobile. Styles `tpw-` isolés.
//
'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { http } from '../../lib/http';

interface TemporaryPasswordResponse {
  temporaryPassword: string;
  expiresAt: string;
  member: { firstName: string; lastName: string; phone: string | null; identifier: string | null };
}

interface Props {
  userId: string;
  name: string;
  disabled?: boolean;
}

/** wa.me exige l'indicatif : sans « + » ni « 00 », on laisse choisir le contact dans WhatsApp. */
function whatsappLink(phone: string | null, text: string): string {
  const compact = (phone ?? '').replace(/[^\d+]/g, '');
  const international = compact.startsWith('+') ? compact.slice(1) : compact.startsWith('00') ? compact.slice(2) : '';
  return `https://wa.me/${international.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

export function TemporaryPasswordButton({ userId, name, disabled = false }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TemporaryPasswordResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const close = () => {
    setOpen(false);
    setResult(null);
    setError(null);
    setCopied(false);
  };

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await http<TemporaryPasswordResponse>(`/accounts/${userId}/temporary-password`, { method: 'POST' }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Réinitialisation impossible.');
    } finally {
      setBusy(false);
    }
  };

  const message = result
    ? `Bonjour ${result.member.firstName}, voici votre mot de passe provisoire : ${result.temporaryPassword}\n` +
      `Connectez-vous ici : ${window.location.origin}/login\n` +
      `Identifiant : ${result.member.identifier ?? ''}\n` +
      'Vous choisirez aussitôt votre propre mot de passe (valable 72 h).'
    : '';

  return (
    <>
      <style>{CSS}</style>
      <button type="button" className="tpw-trigger" onClick={() => setOpen(true)} disabled={disabled}>
        🔑 Réinitialiser le mot de passe
      </button>

      {open && createPortal(
        <div className="tpw-overlay" onClick={(e) => { e.stopPropagation(); if (!busy) close(); }}>
          <div className="tpw-card" role="dialog" aria-modal="true" aria-label="Mot de passe provisoire" onClick={(e) => e.stopPropagation()}>
            <div className="tpw-icon">🔑</div>
            <h3>{name}</h3>

            {!result ? (
              <>
                <p>L’ancien mot de passe ne fonctionnera plus. Le membre devra choisir le sien dès sa connexion.</p>
                {error && <div className="tpw-error">{error}</div>}
                <div className="tpw-row">
                  <button type="button" className="tpw-ghost" onClick={close} disabled={busy}>Annuler</button>
                  <button type="button" className="tpw-main" onClick={() => void generate()} disabled={busy}>
                    {busy ? 'Création…' : 'Créer'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>Notez-le maintenant : il ne sera plus affiché. Valable 72 heures.</p>
                <div className="tpw-code" translate="no">{result.temporaryPassword}</div>
                <div className="tpw-row">
                  <button
                    type="button"
                    className="tpw-ghost"
                    onClick={() => void navigator.clipboard?.writeText(result.temporaryPassword).then(() => setCopied(true))}
                  >
                    {copied ? '✅ Copié' : 'Copier'}
                  </button>
                  <a className="tpw-wa" href={whatsappLink(result.member.phone, message)} target="_blank" rel="noopener noreferrer">
                    WhatsApp
                  </a>
                </div>
                <button type="button" className="tpw-done" onClick={close}>Terminé</button>
              </>
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

const CSS = `
.tpw-trigger{display:flex;align-items:center;justify-content:center;gap:.4rem;width:100%;min-height:44px;margin:.6rem 0;border-radius:14px;border:1.5px dashed #D97706;background:var(--bg-fffbeb,#FFFBEB);color:var(--fg-92400e,#92400E);font-weight:700;font-size:.82rem;cursor:pointer;transition:transform .2s,box-shadow .2s}
.tpw-trigger:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 8px 18px rgba(217,119,6,.18)}
.tpw-trigger:disabled{opacity:.5;cursor:not-allowed}
.tpw-overlay{position:fixed;inset:0;z-index:12000;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:1rem;animation:tpw-fade .2s ease}
.tpw-card{width:100%;max-width:380px;background:var(--bg-ffffff,#fff);color:var(--fg-111827,#111827);border-radius:24px;padding:1.4rem 1.25rem;text-align:center;box-shadow:0 24px 60px rgba(15,23,42,.35);animation:tpw-pop .35s cubic-bezier(.22,1,.36,1);max-height:90svh;overflow-y:auto}
.tpw-icon{width:56px;height:56px;margin:0 auto .6rem;border-radius:18px;display:flex;align-items:center;justify-content:center;font-size:1.6rem;background:linear-gradient(135deg,#FEF3C7,#FDE68A)}
.tpw-card h3{font-size:1.02rem;margin:0 0 .4rem;overflow-wrap:anywhere}
.tpw-card p{font-size:.82rem;line-height:1.5;color:var(--fg-64748b,#64748B);margin:0 0 .9rem}
.tpw-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:1.5rem;font-weight:800;letter-spacing:.14em;padding:.85rem;border-radius:16px;border:1.5px dashed var(--bd-cbd5e1,#CBD5E1);background:var(--bg-f8fafc,#F8FAFC);margin-bottom:.9rem;user-select:all;overflow-wrap:anywhere}
.tpw-row{display:flex;gap:.6rem}
.tpw-row>*{flex:1;min-height:46px;border-radius:14px;font-weight:700;font-size:.85rem;cursor:pointer;display:flex;align-items:center;justify-content:center;text-decoration:none}
.tpw-ghost{background:transparent;border:1.5px solid var(--bd-cbd5e1,#CBD5E1);color:inherit}
.tpw-main{border:none;color:#fff;background:linear-gradient(135deg,#D97706,#B45309)}
.tpw-wa{border:none;color:#fff;background:linear-gradient(135deg,#22C55E,#15803D)}
.tpw-main:disabled,.tpw-ghost:disabled{opacity:.6;cursor:not-allowed}
.tpw-done{margin-top:.8rem;background:none;border:none;color:var(--fg-64748b,#64748B);font-weight:700;font-size:.82rem;cursor:pointer;min-height:36px}
.tpw-error{font-size:.8rem;color:var(--fg-b91c1c,#B91C1C);background:var(--bg-fef2f2,#FEF2F2);border:1px solid var(--bd-fecaca,#FECACA);border-radius:12px;padding:.6rem .75rem;margin-bottom:.8rem}
@media (max-width:540px){.tpw-overlay{align-items:flex-end;padding:0}.tpw-card{max-width:100%;border-radius:24px 24px 0 0;padding-bottom:calc(1.4rem + env(safe-area-inset-bottom))}}
@keyframes tpw-fade{from{opacity:0}to{opacity:1}}
@keyframes tpw-pop{from{opacity:0;transform:translateY(24px) scale(.98)}to{opacity:1;transform:none}}
`;
