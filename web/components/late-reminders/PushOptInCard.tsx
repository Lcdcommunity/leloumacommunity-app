// web/components/late-reminders/PushOptInCard.tsx
//
// v1.1 — « Plus tard » ne masque plus que 1 jour (au lieu de 3) : plus d'appareils abonnés, plus de push livrés.
//
// v1.0 — 🆕 NOUVEAU : invitation, sur l'accueil du membre, à ACTIVER LES NOTIFICATIONS de cet appareil.
//   Sans abonnement push, aucune notification en arrière-plan ne peut arriver (constat : 43 membres relancés, 0 appareil).
//   Avant, la fenêtre d'autorisation n'existait que dans « Paramètres » : presque personne ne l'ouvrait.
//   • Un seul bouton (geste volontaire du membre, exigé par les navigateurs) → autorisation + abonnement.
//   • « Plus tard » masque la carte 1 jour (elle revient chaque jour jusqu'à l'activation). Disparaît dès que l'appareil est abonné.
//   • iPhone/iPad : les notifications exigent l'appli ajoutée à l'écran d'accueil → une aide courte le explique.
//   • Navigateur sans push, ou notifications bloquées : rien (ou une aide si bloquées).
//   Carte ombrée animée, styles `poc-`, thème sombre via variables CSS, mobile d'abord.
//
'use client';

import { useEffect, useState } from 'react';
import { ensurePushSubscription, hasPushSubscription, isPushSupported } from '../../lib/push-client';

type View = 'hidden' | 'ask' | 'ios' | 'blocked' | 'done';
const SNOOZE_KEY = 'assoc_push_optin_snooze_v1';
const SNOOZE_MS = 24 * 60 * 60 * 1000;

function snoozed(): boolean {
  try {
    const t = Number(window.localStorage.getItem(SNOOZE_KEY) || 0);
    return t > Date.now();
  } catch {
    return false;
  }
}

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.('(display-mode: standalone)').matches || nav.standalone === true;
}

export function PushOptInCard() {
  const [view, setView] = useState<View>('hidden');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let off = false;
    void Promise.resolve().then(async () => {
      if (snoozed()) return;
      if (!isPushSupported()) {
        if (isIos() && !isStandalone() && !off) setView('ios');
        return;
      }
      if (Notification.permission === 'denied') return; // le membre a refusé : on ne insiste pas
      if (await hasPushSubscription()) return;
      if (!off) setView('ask');
    });
    return () => { off = true; };
  }, []);

  if (view === 'hidden') return null;

  const later = () => {
    try { window.localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS)); } catch { /* ignoré */ }
    setView('hidden');
  };

  const enable = () => {
    setBusy(true);
    void ensurePushSubscription({ prompt: true })
      .then((st) => setView(st === 'subscribed' ? 'done' : st === 'denied' ? 'blocked' : 'ask'))
      .finally(() => setBusy(false));
  };

  return (
    <section className="poc" aria-live="polite">
      <style>{`
        .poc { display: flex; gap: .85rem; align-items: flex-start; border-radius: 20px; padding: 1rem 1.1rem; margin: 0 0 1.1rem;
          background: var(--bg-ffffff, #fff); border: 1px solid var(--bd-e2e8f0, #E2E8F0); box-shadow: 0 8px 26px rgba(15,23,42,.07);
          animation: pocIn .5s cubic-bezier(.22,1,.36,1) both; }
        @keyframes pocIn { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: none; } }
        @keyframes pocRing { 0%,100% { transform: rotate(0); } 10%,30% { transform: rotate(-14deg); } 20%,40% { transform: rotate(14deg); } 50% { transform: rotate(0); } }
        .poc-ico { flex: none; width: 44px; height: 44px; border-radius: 14px; background: linear-gradient(135deg, #2563EB, #7C3AED); display: flex; align-items: center; justify-content: center; font-size: 1.3rem; animation: pocRing 3.2s ease-in-out infinite; transform-origin: 50% 20%; }
        .poc-body { flex: 1; min-width: 0; }
        .poc-t { margin: 0; font-size: .92rem; font-weight: 800; color: var(--fg-0f172a, #0F172A); }
        .poc-d { margin: .25rem 0 0; font-size: .78rem; line-height: 1.5; color: var(--fg-64748b, #64748B); }
        .poc-actions { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .7rem; }
        .poc-btn { cursor: pointer; font-family: inherit; font-weight: 800; font-size: .8rem; min-height: 42px; padding: .55rem 1.05rem; border-radius: 13px; border: none; color: #fff; background: linear-gradient(135deg, #2563EB, #1D4ED8); box-shadow: 0 8px 18px rgba(37,99,235,.28); }
        .poc-btn:disabled { opacity: .6; }
        .poc-btn:active { transform: scale(.97); }
        .poc-ghost { cursor: pointer; font-family: inherit; font-weight: 700; font-size: .78rem; min-height: 42px; padding: .55rem .9rem; border-radius: 13px; border: 1px solid var(--bd-e2e8f0, #E2E8F0); background: transparent; color: var(--fg-64748b, #64748B); }
        @media (prefers-reduced-motion: reduce) { .poc, .poc-ico { animation: none; } }
      `}</style>
      <div className="poc-ico" aria-hidden="true">🔔</div>
      <div className="poc-body">
        {view === 'ask' && (
          <>
            <h3 className="poc-t">Recevez les messages de votre association</h3>
            <p className="poc-d">Activez les notifications sur ce téléphone pour ne rien manquer, même application fermée. Un seul toucher.</p>
            <div className="poc-actions">
              <button type="button" className="poc-btn" disabled={busy} onClick={enable}>{busy ? 'Activation…' : 'Activer les notifications'}</button>
              <button type="button" className="poc-ghost" onClick={later}>Plus tard</button>
            </div>
          </>
        )}
        {view === 'ios' && (
          <>
            <h3 className="poc-t">Notifications sur iPhone</h3>
            <p className="poc-d">Touchez le bouton Partager de Safari, puis « Sur l&apos;écran d&apos;accueil ». Ouvrez ensuite l&apos;application depuis cette icône pour activer les notifications.</p>
            <div className="poc-actions"><button type="button" className="poc-ghost" onClick={later}>Compris</button></div>
          </>
        )}
        {view === 'blocked' && (
          <>
            <h3 className="poc-t">Notifications bloquées</h3>
            <p className="poc-d">Autorisez les notifications pour ce site dans les réglages de votre navigateur (cadenas près de l&apos;adresse), puis rechargez la page.</p>
            <div className="poc-actions"><button type="button" className="poc-ghost" onClick={later}>Fermer</button></div>
          </>
        )}
        {view === 'done' && (
          <>
            <h3 className="poc-t">✅ Notifications activées</h3>
            <p className="poc-d">Vous recevrez désormais les messages de votre association sur ce téléphone.</p>
            <div className="poc-actions"><button type="button" className="poc-ghost" onClick={() => setView('hidden')}>Fermer</button></div>
          </>
        )}
      </div>
    </section>
  );
}
