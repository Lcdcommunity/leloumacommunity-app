// web/components/accounts/ExistingAccountCard.tsx
//
// v1.0 — 🆕 Inscription refusée parce que le numéro ou l'e-mail est déjà pris : au lieu d'un simple message
//   d'erreur, on propose de se connecter, de retrouver le mot de passe, ou de corriger la saisie.
//
'use client';

import Link from 'next/link';
import { rememberIdentifier } from '../../lib/login-prefill';

interface Props {
  identifier: string;
  kind: 'phone' | 'email';
  onFix: () => void;
}

export function ExistingAccountCard({ identifier, kind, onFix }: Props) {
  const isPhone = kind === 'phone';
  return (
    <div className="eac" role="alert">
      <style>{CSS}</style>
      <div className="eac-head">
        <span className="eac-icon" aria-hidden="true">👋</span>
        <div>
          <strong>Vous avez peut-être déjà un compte</strong>
          <p>
            {isPhone ? 'Le numéro ' : 'L’adresse '}
            <b translate="no">{identifier}</b> est déjà utilisé{isPhone ? '' : 'e'}.
          </p>
        </div>
      </div>
      <Link href="/login" className="eac-btn eac-main" onClick={() => rememberIdentifier(identifier)}>
        Se connecter
      </Link>
      <Link href="/forgot-password" className="eac-btn" onClick={() => rememberIdentifier(identifier)}>
        Mot de passe oublié
      </Link>
      <button type="button" className="eac-fix" onClick={onFix}>
        Ce n’est pas moi : corriger {isPhone ? 'le numéro' : 'l’adresse'}
      </button>
    </div>
  );
}

const CSS = `
.eac{margin-top:1.25rem;display:flex;flex-direction:column;gap:.6rem;padding:1rem;border-radius:18px;background:var(--bg-fff7ed,#FFF7ED);border:1px solid var(--bd-fed7aa,#FED7AA);box-shadow:0 10px 28px rgba(180,83,9,.12);animation:eac-in .45s cubic-bezier(.22,1,.36,1) both}
.eac-head{display:flex;gap:.75rem;align-items:flex-start}
.eac-icon{font-size:1.6rem;line-height:1;transform-origin:70% 80%;animation:eac-wave 1.6s ease-in-out .4s 2}
.eac-head strong{display:block;font-size:.92rem;color:var(--fg-111827,#111827)}
.eac-head p{margin:.2rem 0 0;font-size:.8rem;line-height:1.45;color:var(--fg-64748b,#64748B);overflow-wrap:anywhere}
.eac-btn{display:flex;align-items:center;justify-content:center;min-height:48px;border-radius:12px;font-weight:700;font-size:.86rem;text-decoration:none;background:var(--bg-ffffff,#fff);border:1.5px solid #94A3B8;color:var(--fg-334155,#334155);transition:transform .2s,box-shadow .2s}
.eac-btn:hover{transform:translateY(-1px);box-shadow:0 8px 18px rgba(0,0,0,.1)}
.eac-main{background:#047857;border-color:#047857;color:#fff}
.eac-fix{min-height:40px;border:0;background:none;cursor:pointer;font:inherit;font-size:.78rem;font-weight:700;text-decoration:underline;color:var(--fg-64748b,#64748B)}
@keyframes eac-in{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes eac-wave{0%,100%{transform:rotate(0)}20%{transform:rotate(16deg)}40%{transform:rotate(-10deg)}60%{transform:rotate(12deg)}80%{transform:rotate(-4deg)}}
@media (prefers-reduced-motion:reduce){.eac,.eac-icon{animation:none}}
`;
