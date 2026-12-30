// web/components/ServiceUnavailable.tsx
//
// v1.1 — 🌳 La page vitrine publique ([data-vitrine]) reste lisible quand le serveur dort ou est en
//   panne : son contenu ne dépend pas de l'API. Les autres pages publiques sont inchangées.
//
// v1.0 — 🆕 NOUVEAU : écran « Service momentanément indisponible » sur les pages publiques.
//   Avant : quand le serveur ne répondait plus, le site d'une association affichait l'identité de la
//   plateforme (« Console Grand Chef », « AssoGlobal ») et un formulaire de connexion inutilisable.
//   L'écran est neutre (aucune marque), propose « Réessayer », réessaie seul chaque minute et
//   recharge la page dès que le service répond.
//
'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { env } from '../lib/env';

const PUBLIC_PATHS = ['/', '/login', '/signup', '/forgot-password', '/reset-password'];
const RETRY_SECONDS = 60;
/** Large : un serveur endormi peut mettre du temps à se réveiller. */
const TIMEOUT_MS = 45_000;

/** Vrai si le serveur est injoignable ou en erreur (un domaine inconnu, 404, n'est pas une panne). */
async function serverIsDown(): Promise<boolean> {
  const domain = window.location.hostname.replace(/^www\./, '');
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${env.apiUrl}/public/theme?domain=${encodeURIComponent(domain)}`, {
      signal: controller.signal,
    });
    return res.status >= 500;
  } catch {
    return true;
  } finally {
    window.clearTimeout(timer);
  }
}

export default function ServiceUnavailable() {
  const pathname = usePathname();
  const watched = PUBLIC_PATHS.includes(pathname);

  const [down, setDown] = useState(false);
  const [checking, setChecking] = useState(false);
  const [seconds, setSeconds] = useState(RETRY_SECONDS);

  useEffect(() => {
    if (!watched || document.querySelector('[data-vitrine]')) return;
    let alive = true;
    serverIsDown().then((result) => {
      if (alive) setDown(result);
    });
    return () => {
      alive = false;
    };
  }, [watched]);

  const retry = useCallback(() => {
    setChecking(true);
    serverIsDown().then((stillDown) => {
      if (!stillDown) {
        window.location.reload();
        return;
      }
      setChecking(false);
      setSeconds(RETRY_SECONDS);
    });
  }, []);

  useEffect(() => {
    if (!down || !watched || checking) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState !== 'visible') {
        setSeconds(RETRY_SECONDS);
      } else if (seconds <= 1) {
        retry();
      } else {
        setSeconds(seconds - 1);
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [down, watched, checking, seconds, retry]);

  if (!down || !watched) return null;

  return (
    <div className="su-root" role="alertdialog" aria-modal="true" aria-labelledby="su-title">
      <style>{CSS}</style>
      <div className="su-card">
        <div className="su-icon" aria-hidden="true">
          <span className="su-ring" />
          <span className="su-ring su-ring-late" />
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0V8ZM12 17v4" />
          </svg>
        </div>
        <h2 id="su-title" className="su-title">Service momentanément indisponible</h2>
        <p className="su-text">
          Nous ne parvenons pas à joindre le service pour le moment. Merci de réessayer dans quelques instants.
        </p>
        <button type="button" className="su-btn" onClick={retry} disabled={checking}>
          {checking ? <span className="su-spinner" aria-label="Vérification en cours" /> : 'Réessayer'}
        </button>
        <p className="su-count">
          {checking ? 'Vérification en cours…' : `Nouvel essai automatique dans ${seconds} s`}
        </p>
        <button type="button" className="su-close" onClick={() => setDown(false)}>
          Fermer
        </button>
      </div>
    </div>
  );
}

const CSS = `
.su-root {
  position: fixed; inset: 0; z-index: 100000; overflow-y: auto;
  display: flex; align-items: center; justify-content: center;
  padding: max(env(safe-area-inset-top, 0px), 1rem) 1rem max(env(safe-area-inset-bottom, 0px), 1rem);
  background: linear-gradient(160deg, #eef2ff 0%, #f8fafc 55%, #ecfdf5 100%);
  font-family: 'DM Sans', system-ui, sans-serif;
  animation: su-fade .25s ease both;
}
.su-card {
  width: 100%; max-width: 380px; margin: auto; text-align: center;
  background: #fff; color: #0f172a; border-radius: 24px; padding: 2rem 1.4rem 1.2rem;
  box-shadow: 0 18px 50px rgba(15, 23, 42, .12);
  animation: su-rise .4s cubic-bezier(.22,1,.36,1) both;
}
.su-icon {
  position: relative; width: 68px; height: 68px; margin: 0 auto 1.1rem; border-radius: 50%;
  display: flex; align-items: center; justify-content: center; background: #fff7ed; color: #c2410c;
}
.su-ring { position: absolute; inset: 0; border-radius: 50%; border: 2px solid #fdba74; animation: su-pulse 2.4s ease-out infinite; }
.su-ring-late { animation-delay: 1.2s; }
.su-title { font-size: 1.15rem; font-weight: 700; line-height: 1.35; margin: 0 0 .6rem; }
.su-text { font-size: .9rem; line-height: 1.55; color: #475569; margin: 0 0 1.3rem; }
.su-btn {
  width: 100%; min-height: 46px; border: 0; border-radius: 14px; cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  background: #0f172a; color: #fff; font: 700 .92rem 'DM Sans', system-ui, sans-serif;
  transition: transform .15s;
}
.su-btn:active { transform: scale(.98); }
.su-btn:disabled { opacity: .75; cursor: progress; }
.su-btn:focus-visible, .su-close:focus-visible { outline: 3px solid #60a5fa; outline-offset: 2px; }
.su-spinner { width: 18px; height: 18px; border-radius: 50%; border: 2px solid rgba(255,255,255,.35); border-top-color: #fff; animation: su-spin .8s linear infinite; }
.su-count { font-size: .76rem; color: #64748b; margin: .8rem 0 .2rem; }
.su-close { background: none; border: 0; padding: .5rem 1rem; font-size: .76rem; color: #64748b; text-decoration: underline; cursor: pointer; }
.dark .su-root { background: linear-gradient(160deg, #0f172a 0%, #111b30 100%); }
.dark .su-card { background: #1e293b; color: #f1f5f9; }
.dark .su-text { color: #cbd5e1; }
.dark .su-btn { background: #f1f5f9; color: #0f172a; }
.dark .su-spinner { border-color: rgba(15,23,42,.25); border-top-color: #0f172a; }
.dark .su-count, .dark .su-close { color: #94a3b8; }
@keyframes su-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes su-rise { from { opacity: 0; transform: translateY(16px) } to { opacity: 1; transform: none } }
@keyframes su-pulse { from { transform: scale(1); opacity: .8 } to { transform: scale(1.7); opacity: 0 } }
@keyframes su-spin { to { transform: rotate(360deg) } }
@media (prefers-reduced-motion: reduce) {
  .su-root, .su-card, .su-ring, .su-spinner { animation: none; }
  .su-ring { display: none; }
}
`;
