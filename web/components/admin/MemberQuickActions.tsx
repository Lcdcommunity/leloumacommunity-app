// web/components/admin/MemberQuickActions.tsx
// v1.1 — pas de bouton « Email » pour un membre sans adresse.
//
// v1.0 — 🆕 NOUVEAU : boutons de contact en un geste dans la fiche d'un membre (Appeler, WhatsApp, Email, Carte).
//   Un bouton n'apparaît que s'il peut aboutir : pas d'appel sans numéro, pas de WhatsApp sans indicatif.
//   Styles `mqa-` isolés, thème sombre via variables CSS, mobile d'abord.
//
'use client';

interface MemberQuickActionsProps {
  name: string;
  email: string | null;
  phone?: string | null;
  /** Ouvre l'aperçu de la carte de membre. */
  onCard: () => void;
  disabled?: boolean;
}

/** wa.me exige l'indicatif : un numéro local (06…) serait envoyé au mauvais pays, on ne propose alors pas WhatsApp. */
function whatsappNumber(phone: string): string | null {
  const compact = phone.replace(/[^\d+]/g, '');
  const international = compact.startsWith('+') ? compact.slice(1) : compact.startsWith('00') ? compact.slice(2) : '';
  const digits = international.replace(/\D/g, '');
  return digits.length >= 8 ? digits : null;
}

const ICONS = {
  call: 'M3 5a2 2 0 012-2h3.28a1 1 0 01.95.68l1.5 4.5a1 1 0 01-.5 1.21l-2.26 1.13a11 11 0 005.52 5.52l1.13-2.26a1 1 0 011.21-.5l4.49 1.5a1 1 0 01.68.95V19a2 2 0 01-2 2h-1C9.72 21 3 14.28 3 6V5z',
  chat: 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.42-4.03 8-9 8a9.86 9.86 0 01-4.26-.95L3 20l1.39-3.72C3.51 15.04 3 13.57 3 12c0-4.42 4.03-8 9-8s9 3.58 9 8z',
  mail: 'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z',
  card: 'M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0m-5 8a2 2 0 100-4 2 2 0 000 4zm0 0c1.31 0 2.42.83 2.83 2M9 14a3 3 0 00-2.83 2M15 11h3m-3 4h2',
};

function Icon({ d }: { d: string }) {
  return (
    <svg width="19" height="19" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

export function MemberQuickActions({ name, email, phone, onCard, disabled = false }: MemberQuickActionsProps) {
  const number = phone?.trim();
  const dial = number ? number.replace(/[^\d+]/g, '') : '';
  const whatsapp = number ? whatsappNumber(number) : null;

  return (
    <>
      <style>{CSS}</style>
      <div className="mqa">
        {dial && (
          <a href={`tel:${dial}`} aria-label={`Appeler ${name}`}>
            <Icon d={ICONS.call} /><span>Appeler</span>
          </a>
        )}
        {whatsapp && (
          <a className="wa" href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer" aria-label={`Écrire à ${name} sur WhatsApp`}>
            <Icon d={ICONS.chat} /><span>WhatsApp</span>
          </a>
        )}
        {email && (
          <a href={`mailto:${email}`} aria-label={`Envoyer un email à ${name}`}>
            <Icon d={ICONS.mail} /><span>Email</span>
          </a>
        )}
        <button type="button" onClick={onCard} disabled={disabled} aria-label={`Voir la carte de ${name}`}>
          <Icon d={ICONS.card} /><span>Carte</span>
        </button>
      </div>
    </>
  );
}

const CSS = `
@keyframes mqa-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
.mqa { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: .4rem; margin: -.75rem 0 1.25rem; padding-bottom: 1rem; border-bottom: 1px dashed var(--bd-e2e8f0, #E2E8F0); font-family: 'DM Sans', sans-serif; }
.mqa > a, .mqa > button { box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .3rem; min-width: 0; min-height: 58px; padding: .4rem .2rem; border: 1px solid var(--bd-f1f5f9, #F1F5F9); border-radius: 14px; background: var(--bg-f8fafc, #F8FAFC); font: inherit; font-size: .68rem; font-weight: 700; color: var(--fg-475569, #475569); text-decoration: none; cursor: pointer; animation: mqa-in .35s cubic-bezier(.22,1,.36,1) backwards; transition: background .2s, color .2s, border-color .2s, transform .15s, box-shadow .2s; }
.mqa > :nth-child(2) { animation-delay: .05s; }
.mqa > :nth-child(3) { animation-delay: .1s; }
.mqa > :nth-child(4) { animation-delay: .15s; }
.mqa > a:hover, .mqa > button:hover:not(:disabled) { background: var(--bg-eff6ff, #EFF6FF); border-color: var(--bd-bfdbfe, #BFDBFE); color: var(--fg-1d4ed8, #1D4ED8); transform: translateY(-2px); box-shadow: 0 8px 18px rgba(37,99,235,.14); }
.mqa > a.wa:hover { background: var(--bg-ecfdf5, #ECFDF5); border-color: var(--bd-a7f3d0, #A7F3D0); color: var(--fg-059669, #059669); box-shadow: 0 8px 18px rgba(5,150,105,.14); }
.mqa > a:active, .mqa > button:active:not(:disabled) { transform: scale(.96); }
.mqa > a:focus-visible, .mqa > button:focus-visible { outline: 2px solid #2563EB; outline-offset: 2px; }
.mqa > button:disabled { opacity: .55; cursor: not-allowed; }
@media (prefers-reduced-motion: reduce) { .mqa > a, .mqa > button { animation: none; transition: none; } }
`;
