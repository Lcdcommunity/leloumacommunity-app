// web/components/accounts/WhatsAppButtons.tsx
//
// v1.1 — 🆕 bandeau « Mon solde sur WhatsApp » (historique des cotisations).
//
// v1.0 — 🆕 Boutons WhatsApp. C'est la personne qui envoie le message (pré-rempli) : la réponse lui arrive sur son
//   numéro. Rien ne s'affiche tant que WhatsApp n'est pas configuré côté serveur. Styles `wab-` isolés.
//
'use client';

import { useEffect, useState } from 'react';
import { MyPhoneStatus, WhatsappStatus, whatsappApi } from '../../lib/whatsapp-api';

export function useWhatsappStatus(): WhatsappStatus | null {
  const [status, setStatus] = useState<WhatsappStatus | null>(null);
  useEffect(() => {
    let alive = true;
    whatsappApi.status().then((s) => { if (alive) setStatus(s); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return status;
}

function WhatsAppLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <>
      <style>{CSS}</style>
      <a className="wab-btn" href={href} target="_blank" rel="noopener noreferrer">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3.9 2.5 1.1 2.7.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2 0-.1-.2-.2-.4-.3Z" />
        </svg>
        {children}
      </a>
    </>
  );
}

/** « Mot de passe oublié » : le lien de réinitialisation revient dans la conversation WhatsApp. */
export function WhatsAppResetCard({ number }: { number: string }) {
  // Le domaine dans le message désigne l'association quand une personne est inscrite dans plusieurs.
  const [host, setHost] = useState('');
  useEffect(() => { queueMicrotask(() => setHost(window.location.hostname.replace(/^www\./, ''))); }, []);
  const text = `Mot de passe oublié${host ? ` sur ${host}` : ''}`;

  return (
    <div className="wab-card">
      <WhatsAppLink href={`https://wa.me/${number}?text=${encodeURIComponent(text)}`}>Lien par WhatsApp</WhatsAppLink>
      <p>Envoyez le message tel quel depuis le WhatsApp du numéro de votre compte : le lien arrive en réponse.</p>
    </div>
  );
}

/** Historique des cotisations : une ligne discrète pour recevoir ses mois à régler. */
export function WhatsAppDuesLink() {
  const status = useWhatsappStatus();
  const [host, setHost] = useState('');
  useEffect(() => { queueMicrotask(() => setHost(window.location.hostname.replace(/^www\./, ''))); }, []);
  if (!status?.enabled || !status.number) return null;
  const text = `Cotisation${host ? ` sur ${host}` : ''}`;

  return (
    <>
      <style>{CSS}</style>
      <a className="wab-strip" href={`https://wa.me/${status.number}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
        <span aria-hidden="true">💬</span>
        <span>Mon solde sur WhatsApp</span>
        <span aria-hidden="true">→</span>
      </a>
    </>
  );
}

export function WhatsAppVerifyButton({ url }: { url: string }) {
  return <WhatsAppLink href={url}>Vérifier par WhatsApp</WhatsAppLink>;
}

/** Sur le profil : « numéro vérifié », ou le bouton pour le prouver. Relu au retour de WhatsApp. */
export function MyPhoneVerification({ phone }: { phone?: string | null }) {
  const [status, setStatus] = useState<MyPhoneStatus | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => {
      if (document.visibilityState === 'hidden') return;
      whatsappApi.me().then((s) => { if (alive) setStatus(s); }).catch(() => undefined);
    };
    load();
    document.addEventListener('visibilitychange', load);
    return () => { alive = false; document.removeEventListener('visibilitychange', load); };
  }, [phone]);

  if (!status?.enabled || !status.hasPhone) return null;
  if (status.verified) {
    return (
      <>
        <style>{CSS}</style>
        <span className="wab-ok">✅ Numéro vérifié</span>
      </>
    );
  }
  return status.url ? <div className="wab-inline"><WhatsAppVerifyButton url={status.url} /></div> : null;
}

const CSS = `
.wab-btn{display:flex;align-items:center;justify-content:center;gap:.55rem;width:100%;min-height:48px;padding:.7rem 1rem;border-radius:14px;background:linear-gradient(135deg,#22C55E,#15803D);color:#fff!important;font-weight:700;font-size:.86rem;line-height:1.3;text-align:center;text-decoration:none;box-shadow:0 8px 20px rgba(22,163,74,.28);transition:transform .2s,box-shadow .2s;animation:wab-in .4s cubic-bezier(.22,1,.36,1) both}
.wab-btn svg{flex-shrink:0}
.wab-strip{display:flex;align-items:center;gap:.6rem;min-height:44px;margin:0 0 1rem;padding:.55rem .9rem;border-radius:14px;background:var(--bg-ffffff,#fff);border:1px solid rgba(22,163,74,.22);box-shadow:0 6px 16px rgba(22,163,74,.1);color:var(--fg-047857,#047857);font-weight:700;font-size:.82rem;text-decoration:none;white-space:nowrap;transition:transform .2s;animation:wab-in .4s cubic-bezier(.22,1,.36,1) both}
.wab-strip:hover{transform:translateY(-1px)}
.wab-strip span:last-child{margin-left:auto}
.wab-btn:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(22,163,74,.34)}
.wab-card{margin:0 0 1.1rem;padding:.9rem;border-radius:18px;border:1px solid var(--bd-bbf7d0,#BBF7D0);background:var(--bg-f0fdf4,#F0FDF4)}
.wab-card p{margin:.6rem 0 0;font-size:.76rem;line-height:1.5;text-align:center;color:var(--fg-166534,#166534)}
.wab-inline{margin-top:.6rem}
.wab-ok{display:inline-block;margin-top:.45rem;font-size:.74rem;font-weight:700;color:var(--fg-15803d,#15803D)}
@keyframes wab-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.wab-btn{animation:none}}
`;
