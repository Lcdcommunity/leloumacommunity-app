// web/components/project-gallery/gallery-ui.tsx
//
// v1.0 — 🆕 NOUVEAU (vitrine des projets) : briques communes à la galerie — icônes, image allégée avec repli,
//   vignettes, calque plein écran (portail, défilement bloqué, touche Échap et bouton « Retour » du téléphone).
//
'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, ReactNode, SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { sizedUrl, ShowcasePhoto } from '../../lib/project-showcase';

const PATHS = {
  left: 'M15 18l-6-6 6-6',
  right: 'M9 18l6-6-6-6',
  close: 'M6 6l12 12M18 6L6 18',
  expand: 'M15 3h6v6M21 3l-7 7M9 21H3v-6M3 21l7-7',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  compare: 'M12 3v18M8 8l-4 4 4 4M16 8l4 4-4 4',
  calendar: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z',
  pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
  image: 'M4 5h16v14H4zM8.5 11a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM20 15l-5-5-9 9',
} as const;

export function Icon({ name, size = 16, stroke = 2.2 }: { name: keyof typeof PATHS; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
      <path d={PATHS[name]} />
    </svg>
  );
}

/** Image allégée ; si la version allégée échoue, l'originale ; si elle échoue aussi, un pictogramme. */
export function SmartImage({ url, size, alt = '', className, style, onLoad }: {
  url: string;
  size: 'thumb' | 'main' | 'full';
  alt?: string;
  className?: string;
  style?: CSSProperties;
  onLoad?: (e: SyntheticEvent<HTMLImageElement>) => void;
}) {
  // L'appelant donne `key={url}` : l'état repart de zéro à chaque nouvelle photo.
  const [level, setLevel] = useState(0);
  const sized = sizedUrl(url, size);
  if (level === 2) {
    return <span className={className} style={{ ...style, display: 'grid', placeItems: 'center', color: '#94a3b8' }}><Icon name="image" size={28} stroke={1.6} /></span>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={level === 0 ? sized : url}
      alt={alt}
      className={className}
      style={style}
      draggable={false}
      decoding="async"
      onLoad={onLoad}
      onError={() => setLevel((l) => (l === 0 && sized !== url ? 1 : 2))}
    />
  );
}

/** Rangée de vignettes ; la vignette active reste visible. `progressMs` : barre de défilement automatique. */
export function Thumbnails({ photos, index, onSelect, progressMs, progressKey, dark = false }: {
  photos: ShowcasePhoto[];
  index: number;
  onSelect: (i: number) => void;
  progressMs?: number | null;
  progressKey?: string;
  dark?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Défilement de la seule rangée (scrollIntoView ferait bouger toute la page).
    const row = ref.current;
    const item = row?.children[index] as HTMLElement | undefined;
    if (!row || !item) return;
    const left = item.offsetLeft - (row.clientWidth - item.offsetWidth) / 2;
    row.scrollTo({ left, behavior: 'smooth' });
  }, [index, photos.length]);

  return (
    <div ref={ref} className={`pg-thumbs${dark ? ' pg-thumbs-dark' : ''}`}>
      {photos.map((p, i) => (
        <button key={p.url} type="button" className={`pg-thumb${i === index ? ' on' : ''}`} onClick={() => onSelect(i)}
          aria-label={`Photo ${i + 1} sur ${photos.length}`} aria-current={i === index}>
          <SmartImage key={p.url} url={p.url} size="thumb" className="pg-thumb-img" />
          {i === index && progressMs ? (
            <span className="pg-progress"><span key={progressKey} style={{ animationDuration: `${progressMs}ms` }} /></span>
          ) : null}
        </button>
      ))}
      <style>{`
        .pg-thumbs { position: relative; display: flex; gap: 7px; overflow-x: auto; padding: 2px 1px 11px; scrollbar-width: none; -webkit-overflow-scrolling: touch; min-width: 0; }
        .pg-thumbs::-webkit-scrollbar { display: none; }
        .pg-thumb { position: relative; flex: 0 0 calc((100% - 21px) / 4); max-width: 88px; aspect-ratio: 1 / 1; padding: 2px; border: 2px solid transparent; border-radius: 15px; background: none; cursor: pointer; opacity: .72; transition: opacity .2s, border-color .2s, transform .2s; }
        .pg-thumb:hover { opacity: 1; transform: translateY(-1px); }
        .pg-thumb.on { opacity: 1; border-color: var(--pg-ring, #3f9d68); }
        .pg-thumb:focus-visible { outline: 2px solid var(--pg-ring, #3f9d68); outline-offset: 1px; }
        .pg-thumb-img { width: 100%; height: 100%; object-fit: cover; border-radius: 10px; display: block; }
        .pg-progress { position: absolute; left: 8px; right: 8px; bottom: -8px; height: 3px; border-radius: 9px; background: var(--bg-e2e8f0, #dbe7e0); overflow: hidden; }
        .pg-progress > span { display: block; height: 100%; background: var(--pg-ring, #3f9d68); animation: pgFill linear forwards; }
        @keyframes pgFill { from { width: 0; } to { width: 100%; } }
        .pg-thumbs-dark .pg-thumb { flex-basis: 62px; opacity: .5; }
        .pg-thumbs-dark .pg-thumb.on { opacity: 1; border-color: #fff; }
      `}</style>
    </div>
  );
}

const noSubscribe = () => () => {};
/** Vrai seulement dans le navigateur (un portail ne peut pas être rendu côté serveur). */
const useIsClient = () => useSyncExternalStore(noSubscribe, () => true, () => false);

type OverlayState = { pgOverlay?: boolean } | null;

/** Revenir en arrière retire l'entrée d'historique ajoutée à l'ouverture (l'événement « popstate » ferme le calque). */
function closeThrough(onClose: () => void) {
  if ((window.history.state as OverlayState)?.pgOverlay) window.history.back();
  else onClose();
}

/**
 * Calque plein écran rendu dans <body> (les animations des tableaux de bord emprisonneraient un `position: fixed`).
 * `children` reçoit la fonction de fermeture, commune au bouton, à Échap et au « Retour » du téléphone.
 */
export function Overlay({ label, onClose, onKey, children }: {
  label: string;
  onClose: () => void;
  onKey?: (key: string) => void;
  children: (close: () => void) => ReactNode;
}) {
  const isClient = useIsClient();
  const box = useRef<HTMLDivElement>(null);
  const handlers = useRef({ onClose, onKey });
  useEffect(() => { handlers.current = { onClose, onKey }; }, [onClose, onKey]);

  useEffect(() => {
    if (!isClient) return;
    const overflow = document.body.style.overflow;
    const focused = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    if (!(window.history.state as OverlayState)?.pgOverlay) {
      window.history.pushState({ ...(window.history.state ?? {}), pgOverlay: true }, '');
    }
    const pop = () => handlers.current.onClose();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeThrough(handlers.current.onClose);
      else handlers.current.onKey?.(e.key);
    };
    window.addEventListener('popstate', pop);
    window.addEventListener('keydown', key);
    box.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener('popstate', pop);
      window.removeEventListener('keydown', key);
      focused?.focus?.({ preventScroll: true });
    };
  }, [isClient]);

  if (!isClient) return null;
  return createPortal(
    <div ref={box} className="pg-overlay" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
      {children(() => closeThrough(onClose))}
      <style>{`
        .pg-overlay { position: fixed; inset: 0; z-index: 1000; background: #07090d; color: #fff; display: flex; flex-direction: column; outline: none; animation: pgFade .22s ease; font-family: 'DM Sans', sans-serif; padding-bottom: env(safe-area-inset-bottom); }
        .pg-top { position: relative; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: calc(env(safe-area-inset-top) + 12px) 14px 10px; font-size: 13px; font-weight: 700; }
        .pg-round { width: 42px; height: 42px; flex: 0 0 42px; border-radius: 50%; border: none; background: rgba(255,255,255,.14); color: #fff; display: grid; place-items: center; cursor: pointer; transition: background .2s, transform .15s; }
        .pg-round:hover { background: rgba(255,255,255,.26); }
        .pg-round:active { transform: scale(.94); }
        @keyframes pgFade { from { opacity: 0; } to { opacity: 1; } }
      `}</style>
    </div>,
    document.body,
  );
}
