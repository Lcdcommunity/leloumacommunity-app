// web/components/admin/CreatedAccountCard.tsx
//
// v1.0 — 🔥 CORRIGÉ (écran « Compte créé ») : le mot de passe, affiché en très grand sur une seule ligne,
//   débordait de la fenêtre sur mobile. Il passe désormais à la ligne et s'adapte à la largeur.
//   🆕 Copie des identifiants et envoi au membre (WhatsApp ou partage du téléphone) avec le lien de connexion.
//
'use client';

import { useState } from 'react';

interface Props {
  firstName: string;
  email: string;
  password: string;
  phone?: string;
}

/** wa.me n'accepte qu'un numéro international ; un numéro local ouvre le choix du contact. */
function whatsappNumber(phone?: string): string {
  const raw = (phone ?? '').trim();
  if (raw.startsWith('+')) return raw.replace(/\D/g, '');
  if (raw.startsWith('00')) return raw.slice(2).replace(/\D/g, '');
  return '';
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Contexte sans accès au presse-papiers (ancien navigateur, http) : copie par sélection.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

export function CreatedAccountCard({ firstName, email, password, phone }: Props) {
  const [copied, setCopied] = useState<'email' | 'password' | 'all' | 'error' | null>(null);

  const message = () =>
    [
      `Bonjour ${firstName},`,
      'Votre compte est prêt.',
      `Connexion : ${window.location.origin}/login`,
      `Identifiant : ${email}`,
      `Mot de passe : ${password}`,
      'Pensez à changer ce mot de passe après votre première connexion.',
    ].join('\n');

  const copy = (what: 'email' | 'password' | 'all') => {
    const text = what === 'email' ? email : what === 'password' ? password : message();
    void copyText(text).then((ok) => {
      setCopied(ok ? what : 'error');
      window.setTimeout(() => setCopied(null), 2200);
    });
  };

  const sendWhatsApp = () => {
    window.open(`https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(message())}`, '_blank', 'noopener,noreferrer');
  };

  const share = () => {
    if (typeof navigator.share !== 'function') { copy('all'); return; }
    // L'annulation du partage par l'utilisateur n'est pas une erreur.
    void navigator.share({ text: message() }).catch(() => {});
  };

  return (
    <div className="cac" role="status">
      <style>{CSS}</style>
      <div className="cac-check" aria-hidden="true">
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 13l4 4L19 7" />
        </svg>
      </div>
      <div className="cac-title">Compte créé avec succès !</div>
      <p className="cac-text">Le compte est actif. Remettez ces identifiants au membre pour sa connexion.</p>

      <div className="cac-field">
        <span className="cac-label">Adresse email</span>
        <span className="cac-value" translate="no">{email}</span>
        <button type="button" className="cac-copy" onClick={() => copy('email')}>{copied === 'email' ? '✓ Copié' : 'Copier'}</button>
      </div>
      <div className="cac-field">
        <span className="cac-label">Mot de passe</span>
        <span className="cac-value cac-pwd" translate="no">{password}</span>
        <button type="button" className="cac-copy" onClick={() => copy('password')}>{copied === 'password' ? '✓ Copié' : 'Copier'}</button>
      </div>

      <div className="cac-actions">
        <button type="button" className="cac-btn wa" onClick={sendWhatsApp}>💬 Envoyer par WhatsApp</button>
        <button type="button" className="cac-btn" onClick={share}>📤 Partager</button>
        <button type="button" className="cac-btn" onClick={() => copy('all')}>{copied === 'all' ? '✓ Copié' : '📋 Tout copier'}</button>
      </div>
      {copied === 'error' && <p className="cac-error" role="alert">Copie impossible : sélectionnez le texte à la main.</p>}
    </div>
  );
}

const CSS = `
.cac { display: flex; flex-direction: column; align-items: stretch; gap: .75rem; text-align: center; width: 100%; min-width: 0; font-family: 'DM Sans', sans-serif; }
.cac * { box-sizing: border-box; }
.cac-check { align-self: center; width: 68px; height: 68px; border-radius: 50%; display: grid; place-items: center; color: #fff; background: linear-gradient(135deg, #059669, #10B981); box-shadow: 0 12px 28px rgba(5,150,105,.35); animation: cacPop .55s cubic-bezier(.34,1.56,.64,1) both; }
.cac-check path { stroke-dasharray: 24; stroke-dashoffset: 24; animation: cacDraw .45s .3s ease forwards; }
.cac-title { font-size: 1.05rem; font-weight: 800; color: var(--fg-047857, #047857); }
.cac-text { margin: 0; font-size: .82rem; line-height: 1.5; color: var(--fg-6b7280, #6B7280); }
.cac-field { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'label copy' 'value copy'; align-items: center; column-gap: .75rem; row-gap: .2rem; text-align: left; padding: .8rem .9rem; border-radius: 16px; background: var(--bg-ffffff, #fff); border: 1px solid var(--bd-e2e8f0, #E2E8F0); box-shadow: 0 5px 16px rgba(15,23,42,.07); animation: cacUp .4s .15s cubic-bezier(.22,1,.36,1) both; }
.cac-label { grid-area: label; font-size: .65rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--fg-9ca3af, #9CA3AF); }
.cac-value { grid-area: value; font-size: .9rem; font-weight: 700; color: var(--fg-111827, #111827); overflow-wrap: anywhere; word-break: break-word; user-select: all; }
.cac-pwd { font-family: ui-monospace, 'SFMono-Regular', Menlo, monospace; font-size: clamp(1.15rem, 5.5vw, 1.6rem); font-weight: 900; letter-spacing: .03em; line-height: 1.3; color: var(--fg-064e3b, #064E3B); white-space: pre-wrap; }
.cac-copy { grid-area: copy; min-height: 40px; min-width: 76px; padding: 0 .7rem; border-radius: 10px; border: 1px solid var(--bd-a7f3d0, #A7F3D0); background: var(--bg-ecfdf5, #ECFDF5); color: var(--fg-047857, #047857); font: inherit; font-size: .75rem; font-weight: 800; cursor: pointer; }
.cac-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .55rem; animation: cacUp .4s .25s cubic-bezier(.22,1,.36,1) both; }
.cac-btn { min-height: 46px; padding: .4rem .6rem; border-radius: 12px; border: 1px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-f8fafc, #F8FAFC); color: var(--fg-0f172a, #0F172A); font: inherit; font-size: .8rem; font-weight: 800; cursor: pointer; transition: transform .18s, box-shadow .18s; }
.cac-btn:hover { transform: translateY(-2px); box-shadow: 0 8px 18px rgba(15,23,42,.1); }
.cac-btn.wa { grid-column: 1 / -1; border: 0; color: #fff; background: linear-gradient(135deg, #128C7E, #25D366); box-shadow: 0 8px 20px rgba(37,211,102,.3); }
.cac-error { margin: 0; font-size: .75rem; font-weight: 700; color: var(--fg-b91c1c, #B91C1C); }
@keyframes cacPop { from { transform: scale(.3); opacity: 0; } to { transform: scale(1); opacity: 1; } }
@keyframes cacDraw { to { stroke-dashoffset: 0; } }
@keyframes cacUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .cac *, .cac { animation: none !important; transition: none !important; } .cac-check path { stroke-dashoffset: 0; } }
`;
