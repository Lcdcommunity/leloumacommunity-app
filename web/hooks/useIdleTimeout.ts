// web/hooks/useIdleTimeout.ts
//
// v2.0 — 🔒 RÉÉCRIT (déconnexion automatique sur inactivité). Ce hook n'était
//   utilisé nulle part et AppShell contenait sa propre copie de la logique, en
//   dur (15 min) et avec un setTimeout relancé à CHAQUE mousemove. Désormais
//   c'est l'implémentation unique, utilisée par components/auth/IdleLogoutGuard :
//   - durée configurable : NEXT_PUBLIC_IDLE_TIMEOUT_MINUTES (défaut 15,
//     0 = désactivé, plafonné à 720) ;
//   - avertissement NEXT_PUBLIC_IDLE_WARNING_SECONDS (défaut 60) avant la
//     déconnexion, avec bouton « Rester connecté » ;
//   - activité partagée entre onglets (localStorage) : travailler dans un onglet
//     ne déconnecte plus l'autre ;
//   - activité échantillonnée (1 fois/s max) au lieu d'un timer par événement ;
//   - contrôle à la reprise (veille, écran verrouillé, onglet en arrière-plan).
//
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../lib/api-client';
import { clearAuthState } from '../lib/auth-store';

const ACTIVITY_KEY = 'assoc_last_activity_v1';
const ACTIVITY_EVENTS: Array<keyof DocumentEventMap> = [
  'mousedown',
  'mousemove',
  'keydown',
  'scroll',
  'touchstart',
  'click',
  'wheel',
];

function readEnvNumber(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.floor(n), min), max);
}

/** Durée d'inactivité (minutes) ; 0 = fonction désactivée. */
export function getIdleTimeoutMinutes(): number {
  return readEnvNumber(process.env.NEXT_PUBLIC_IDLE_TIMEOUT_MINUTES, 15, 0, 720);
}

export type IdleTimeoutState = {
  /** true pendant le compte à rebours qui précède la déconnexion */
  warning: boolean;
  secondsLeft: number;
  stayLoggedIn: () => void;
  logoutNow: () => void;
};

export function useIdleTimeout(options?: { minutes?: number; warningSeconds?: number }): IdleTimeoutState {
  const router = useRouter();
  const minutes = options?.minutes ?? getIdleTimeoutMinutes();
  const warningSeconds =
    options?.warningSeconds ?? readEnvNumber(process.env.NEXT_PUBLIC_IDLE_WARNING_SECONDS, 60, 0, 600);

  const [warning, setWarning] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const lastActivityRef = useRef(0);
  const lastWriteRef = useRef(0);
  const warningRef = useRef(false);
  const loggingOutRef = useRef(false);

  const logoutNow = useCallback(() => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    void (async () => {
      try {
        await api.logout();
      } catch (error) {
        console.warn('Déconnexion par inactivité : appel serveur impossible.', error);
      } finally {
        clearAuthState();
        router.replace('/login?reason=idle');
      }
    })();
  }, [router]);

  const markActivity = useCallback((force = false) => {
    // Pendant l'avertissement, seul le bouton « Rester connecté » (force) compte :
    // un simple mouvement de souris ne doit pas annuler le compte à rebours.
    if (warningRef.current && !force) return;
    const now = Date.now();
    if (!force && now - lastActivityRef.current < 1000) return;
    lastActivityRef.current = now;
    if (force || now - lastWriteRef.current > 5000) {
      lastWriteRef.current = now;
      try {
        localStorage.setItem(ACTIVITY_KEY, String(now));
      } catch {
        // stockage indisponible : l'activité reste suivie dans cet onglet
      }
    }
  }, []);

  const stayLoggedIn = useCallback(() => {
    markActivity(true);
    warningRef.current = false;
    setWarning(false);
  }, [markActivity]);

  useEffect(() => {
    if (minutes <= 0) return;

    const timeoutMs = minutes * 60_000;
    const warnMs = Math.min(warningSeconds * 1000, Math.floor(timeoutMs / 2));
    loggingOutRef.current = false;

    const tick = () => {
      if (loggingOutRef.current) return;
      const now = Date.now();
      let last = lastActivityRef.current;
      try {
        const stored = Number(localStorage.getItem(ACTIVITY_KEY));
        if (Number.isFinite(stored) && stored > last) {
          last = stored;
          lastActivityRef.current = stored;
        }
      } catch {
        // ignoré
      }

      const idle = now - last;
      if (idle >= timeoutMs) {
        logoutNow();
      } else if (warnMs > 0 && idle >= timeoutMs - warnMs) {
        warningRef.current = true;
        setWarning(true);
        setSecondsLeft(Math.max(1, Math.ceil((timeoutMs - idle) / 1000)));
      } else if (warningRef.current) {
        // activité détectée dans un autre onglet pendant l'avertissement
        warningRef.current = false;
        setWarning(false);
      }
    };

    const onActivity = () => markActivity(false);
    const onVisible = () => {
      if (document.visibilityState === 'visible') tick();
    };

    markActivity(true);
    ACTIVITY_EVENTS.forEach((evt) => document.addEventListener(evt, onActivity, { passive: true }));
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(tick, 1000);

    return () => {
      window.clearInterval(interval);
      ACTIVITY_EVENTS.forEach((evt) => document.removeEventListener(evt, onActivity));
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [minutes, warningSeconds, markActivity, logoutNow]);

  return { warning, secondsLeft, stayLoggedIn, logoutNow };
}
