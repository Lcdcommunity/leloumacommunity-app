// web/components/project-gallery/ProjectShowcase.tsx
//
// v1.0 — 🆕 NOUVEAU : VITRINE DES PROJETS des tableaux de bord. La photo passe au premier plan (grande, entière,
//   sans voile ni texte par-dessus), avec vignettes, défilement automatique, glissement, plein écran,
//   photos du journal d'avancement et comparaison « Avant / Après ». Cadre adapté à la forme de la photo ;
//   deux colonnes quand la largeur disponible le permet.
//   Le défilement s'arrête quand la vitrine n'est pas à l'écran, au survol de la souris, quand un plein écran est
//   ouvert ou si l'appareil demande à réduire les animations.
//
'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { PointerEvent as ReactPointerEvent, SyntheticEvent } from 'react';
import { formatDate } from '../../lib/format';
import { dashboardStatusStyle, fitFor, frameRatio, mergePhotos, pickBeforeAfter, sizedUrl, ShowcasePhoto } from '../../lib/project-showcase';
import { BeforeAfter } from './BeforeAfter';
import { Icon, SmartImage, Thumbnails } from './gallery-ui';
import { PhotoViewer } from './PhotoViewer';
import { useJournalPhotos } from './useJournalPhotos';

export interface ShowcaseItem {
  key: string;
  id: string;
  kind: 'PROJECT' | 'EVENT';
  title: string;
  status?: string;
  date?: string | Date | null;
  location?: string | null;
  photos: ShowcasePhoto[];
}

/** Couleur de l'espace (mêmes teintes que le menu : membre, admin d'antenne, super admin). */
export type ShowcaseAccent = 'member' | 'antenna' | 'super';

const ACCENTS: Record<ShowcaseAccent, { from: string; to: string; ring: string; glow: string }> = {
  member:  { from: '#4fae7c', to: '#2f6b4c', ring: '#3f9d68', glow: 'rgba(47,107,76,.28)' },
  antenna: { from: '#3b82f6', to: '#1d4ed8', ring: '#2563eb', glow: 'rgba(29,78,216,.28)' },
  super:   { from: '#ef4444', to: '#b91c1c', ring: '#dc2626', glow: 'rgba(185,28,28,.26)' },
};

const SLOW_MS = 12000; // après une action de l'utilisateur, on lui laisse le temps de regarder

const MOTION = '(prefers-reduced-motion: reduce)';
const watchMotion = (cb: () => void) => {
  const mq = window.matchMedia(MOTION);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};
const useReducedMotion = () => useSyncExternalStore(watchMotion, () => window.matchMedia(MOTION).matches, () => false);

export function ProjectShowcase({ items, accent = 'member', onOpenProject, intervalMs = 5000 }: {
  items: ShowcaseItem[];
  accent?: ShowcaseAccent;
  onOpenProject?: (projectId: string) => void;
  intervalMs?: number;
}) {
  const [position, setPosition] = useState({ item: 0, photo: 0 });
  const [overlay, setOverlay] = useState<'viewer' | 'compare' | null>(null);
  const [slow, setSlow] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [visible, setVisible] = useState(false);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const [fits, setFits] = useState<Record<string, 'cover' | 'contain'>>({});
  const frame = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number } | null>(null);
  const reduced = useReducedMotion();

  const itemIndex = Math.min(position.item, Math.max(items.length - 1, 0));
  const item: ShowcaseItem | undefined = items[itemIndex];
  const journal = useJournalPhotos(item?.kind === 'PROJECT' ? item.id : null);
  const photos = useMemo(() => mergePhotos(item?.photos ?? [], journal), [item, journal]);
  const index = Math.min(position.photo, Math.max(photos.length - 1, 0));
  const photo: ShowcasePhoto | undefined = photos[index];
  const pair = useMemo(() => pickBeforeAfter(photos), [photos]);

  const delay = slow ? SLOW_MS : intervalMs;
  const playing = visible && !hovered && !overlay && !reduced && (photos.length > 1 || items.length > 1);

  const showPhoto = (i: number) => { setSlow(true); setPosition({ item: itemIndex, photo: i }); };
  const stepPhoto = (d: 1 | -1) => { if (photos.length > 1) showPhoto((index + d + photos.length) % photos.length); };
  const stepItem = (d: 1 | -1) => { setSlow(true); setPosition({ item: (itemIndex + d + items.length) % items.length, photo: 0 }); };

  // Défilement automatique : photo suivante, puis projet suivant.
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      setSlow(false);
      setPosition(index + 1 < photos.length
        ? { item: itemIndex, photo: index + 1 }
        : { item: (itemIndex + 1) % items.length, photo: 0 });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [playing, delay, itemIndex, index, photos.length, items.length]);

  useEffect(() => {
    const node = frame.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.intersectionRatio >= 0.5), { threshold: [0, 0.5, 1] });
    observer.observe(node);
    return () => observer.disconnect();
  }, [item?.key]); // la carte est recréée à chaque projet : on observe le nouveau cadre

  // Précharge la photo suivante pour un enchaînement sans blanc.
  const nextUrl = photos.length > 1 ? photos[(index + 1) % photos.length].url : null;
  useEffect(() => {
    if (!nextUrl) return;
    const img = new window.Image();
    img.src = sizedUrl(nextUrl, 'main');
  }, [nextUrl]);

  if (!item) return null;

  const colors = ACCENTS[accent];
  const status = item.kind === 'PROJECT' && item.status ? dashboardStatusStyle(item.status) : null;
  const ratio = ratios[item.key] ?? (photos.length ? 4 / 3 : 16 / 9);

  function loaded(e: SyntheticEvent<HTMLImageElement>) {
    const img = e.currentTarget;
    const box = frame.current;
    if (!img.naturalWidth || !box || !item || !photo) return;
    const natural = img.naturalWidth / img.naturalHeight;
    // La première photo vue donne sa forme au cadre (stable pendant tout le projet).
    const shape = ratios[item.key] ?? frameRatio(img.naturalWidth, img.naturalHeight);
    if (!ratios[item.key]) setRatios((r) => ({ ...r, [item.key]: shape }));
    const wide = (box.closest('.ps-root')?.clientWidth ?? 0) >= 760;
    const height = wide ? 480 : Math.min(box.clientWidth / shape, window.innerHeight * 0.72);
    const fit = fitFor(natural, box.clientWidth / height);
    setFits((f) => (f[photo.url] === fit ? f : { ...f, [photo.url]: fit }));
  }

  const down = (e: ReactPointerEvent) => { press.current = { x: e.clientX, y: e.clientY }; };
  const up = (e: ReactPointerEvent) => {
    const from = press.current;
    press.current = null;
    if (!from || !photo) return;
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) stepPhoto(dx < 0 ? 1 : -1);
    else if (Math.abs(dx) < 8 && Math.abs(dy) < 8) setOverlay('viewer');
  };

  const closeOverlay = () => { setOverlay(null); setHovered(false); };

  return (
    <>
    <section
      className="ps-root"
      style={{ '--ps-from': colors.from, '--ps-to': colors.to, '--ps-glow': colors.glow, '--pg-ring': colors.ring } as React.CSSProperties}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
    >
      <div className="ps-head">
        <h2>{items.every((i) => i.kind === 'PROJECT') ? 'Nos projets' : 'À la une'}</h2>
        {items.length > 1 && (
          <div className="ps-nav">
            <span>{itemIndex + 1} / {items.length}</span>
            <button type="button" onClick={() => stepItem(-1)} aria-label="Projet précédent"><Icon name="left" size={17} stroke={2.4} /></button>
            <button type="button" onClick={() => stepItem(1)} aria-label="Projet suivant"><Icon name="right" size={17} stroke={2.4} /></button>
          </div>
        )}
      </div>

      <article className="ps-card" key={item.key}>
        <div
          ref={frame}
          className={`ps-frame${photo ? '' : ' empty'}`}
          style={{ aspectRatio: String(ratio) }}
          {...(photo ? {
            role: 'button',
            tabIndex: 0,
            'aria-label': 'Afficher en plein écran',
            onPointerDown: down,
            onPointerUp: up,
            onPointerCancel: () => { press.current = null; },
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOverlay('viewer'); }
              if (e.key === 'ArrowRight') stepPhoto(1);
              if (e.key === 'ArrowLeft') stepPhoto(-1);
            },
          } : {})}
        >
          {photo ? (
            <>
              <div className="ps-blur" style={{ backgroundImage: `url("${sizedUrl(photo.url, 'thumb')}")` }} />
              <SmartImage key={photo.url} url={photo.url} size="main" alt={photo.caption || item.title} className="ps-photo"
                style={{ objectFit: fits[photo.url] ?? 'contain' }} onLoad={loaded} />
              <span className="ps-pill">
                <Icon name="expand" size={14} stroke={2.4} />
                <span className="ps-pill-text">Plein écran</span>
                <span translate="no">{index + 1} / {photos.length}</span>
              </span>
              {photos.length > 1 && (['left', 'right'] as const).map((side) => (
                <button key={side} type="button" className={`ps-arrow ps-${side}`}
                  aria-label={side === 'left' ? 'Photo précédente' : 'Photo suivante'}
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                  onClick={() => stepPhoto(side === 'left' ? -1 : 1)}>
                  <Icon name={side} size={20} stroke={2.4} />
                </button>
              ))}
            </>
          ) : (
            <span className="ps-nophoto"><Icon name="image" size={34} stroke={1.5} />Pas encore de photo</span>
          )}
        </div>

        <div className="ps-photos">
          {photos.length > 1 && (
            <>
              <div className="ps-label">Photos</div>
              <Thumbnails photos={photos} index={index} onSelect={showPhoto}
                progressMs={playing ? delay : null} progressKey={`${item.key}-${index}-${delay}`} />
            </>
          )}
        </div>

        <div className="ps-info">
          {status ? (
            <span className="ps-badge" style={{ background: status.bg, color: status.color }}><i style={{ background: status.bar }} />{status.label}</span>
          ) : item.kind === 'EVENT' ? (
            <span className="ps-badge ps-event"><i />Événement</span>
          ) : null}
          <h3 translate="no">{item.title}</h3>
          {(item.date || item.location) && (
            <div className="ps-meta">
              {item.date && <span><Icon name="calendar" size={15} stroke={2} />{formatDate(item.date)}</span>}
              {item.location && <span><Icon name="pin" size={15} stroke={2} /><em translate="no">{item.location}</em></span>}
            </div>
          )}
        </div>

        {((item.kind === 'PROJECT' && onOpenProject) || pair) && (
          <div className="ps-actions">
            {item.kind === 'PROJECT' && onOpenProject && (
              <button type="button" className="ps-main" onClick={() => onOpenProject(item.id)}>Voir le projet<Icon name="arrow" size={16} stroke={2.5} /></button>
            )}
            {pair && (
              <button type="button" className="ps-second" onClick={() => setOverlay('compare')}><Icon name="compare" size={17} />Avant / Après</button>
            )}
          </div>
        )}
      </article>

      <style>{`
        .ps-root { container-type: inline-size; width: 100%; min-width: 0; margin-bottom: 1.5rem; font-family: 'DM Sans', sans-serif; }
        .ps-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; padding: 0 2px; }
        .ps-head h2 { margin: 0; font-size: 13px; font-weight: 800; letter-spacing: .13em; text-transform: uppercase; color: var(--fg-1f2937, #1f2937); }
        .ps-nav { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 700; color: var(--fg-6b7280, #6b7280); }
        .ps-nav button { width: 38px; height: 38px; border-radius: 12px; border: 1px solid var(--bd-e5e7eb, #e5e7eb); background: var(--bg-ffffff, #fff); color: var(--pg-ring); display: grid; place-items: center; cursor: pointer; box-shadow: 0 3px 12px rgba(30,60,90,.08); transition: transform .15s, box-shadow .2s; }
        .ps-nav button:hover { transform: translateY(-1px); box-shadow: 0 6px 18px rgba(30,60,90,.14); }
        .ps-nav button:active { transform: scale(.95); }

        .ps-card { display: flex; flex-direction: column; background: var(--bg-ffffff, #fff); border-radius: 26px; overflow: hidden; box-shadow: 0 16px 40px rgba(30,60,90,.13); animation: psIn .45s cubic-bezier(.22,1,.36,1); }
        .ps-frame { position: relative; width: 100%; max-height: 72vh; min-height: 220px; overflow: hidden; background: #111827; cursor: zoom-in; touch-action: pan-y; user-select: none; -webkit-tap-highlight-color: transparent; transition: aspect-ratio .35s ease; }
        .ps-frame:focus-visible { outline: 3px solid var(--pg-ring); outline-offset: -3px; }
        .ps-frame.empty { cursor: default; min-height: 180px; background: linear-gradient(135deg, var(--ps-from), var(--ps-to)); }
        .ps-blur { position: absolute; inset: -40px; background-size: cover; background-position: center; filter: blur(30px) brightness(.74); }
        .ps-photo { position: absolute; inset: 0; width: 100%; height: 100%; animation: psFade .5s ease; pointer-events: none; }
        .ps-pill { position: absolute; right: 12px; bottom: 12px; display: flex; align-items: center; gap: 7px; background: rgba(15,23,42,.62); color: #fff; border-radius: 99px; padding: 7px 12px; font-size: 12px; font-weight: 700; backdrop-filter: blur(6px); }
        .ps-pill-text { display: none; }
        .ps-arrow { position: absolute; top: 50%; margin-top: -20px; width: 40px; height: 40px; border-radius: 50%; border: none; background: rgba(15,23,42,.55); color: #fff; display: grid; place-items: center; cursor: pointer; opacity: 0; transition: opacity .2s, background .2s; }
        .ps-arrow:hover { background: rgba(15,23,42,.8); }
        .ps-left { left: 12px; } .ps-right { right: 12px; }
        .ps-frame:hover .ps-arrow, .ps-arrow:focus-visible { opacity: 1; }
        @media (hover: none) { .ps-arrow { display: none; } }
        .ps-nophoto { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: rgba(255,255,255,.85); font-size: 13px; font-weight: 600; }

        .ps-photos { padding: 10px 12px 0; min-width: 0; }
        .ps-photos:empty { padding-top: 6px; }
        .ps-label { display: none; }
        .ps-info { display: flex; flex-direction: column; gap: 9px; padding: 8px 16px 16px; min-width: 0; }
        .ps-badge { align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; border-radius: 99px; padding: 5px 11px; font-size: 11px; font-weight: 800; letter-spacing: .06em; }
        .ps-badge i { width: 6px; height: 6px; border-radius: 50%; }
        .ps-event { background: var(--bg-ecfdf5, #ecfdf5); color: var(--fg-047857, #047857); }
        .ps-event i { background: #10b981; }
        .ps-info h3 { margin: 0; font-family: 'Cormorant Garamond', serif; font-size: 24px; font-weight: 700; line-height: 1.17; color: var(--fg-111827, #111827); overflow-wrap: anywhere; }
        .ps-meta { display: flex; flex-wrap: wrap; gap: 6px 16px; color: var(--fg-6b7280, #5b6472); font-size: 13px; font-weight: 600; }
        .ps-meta span { display: flex; align-items: center; gap: 6px; min-width: 0; }
        .ps-meta em { font-style: normal; overflow-wrap: anywhere; }
        .ps-actions { display: flex; flex-wrap: wrap; gap: 9px; padding: 0 16px 16px; }
        .ps-actions button { flex: 1 1 140px; min-height: 48px; border-radius: 15px; display: flex; align-items: center; justify-content: center; gap: 9px; font: 700 14px 'DM Sans', sans-serif; cursor: pointer; transition: transform .15s, box-shadow .2s, background .2s; }
        .ps-actions button:hover { transform: translateY(-1px); }
        .ps-actions button:active { transform: scale(.98); }
        .ps-main { border: none; color: #fff; background: linear-gradient(135deg, var(--ps-from), var(--ps-to)); box-shadow: 0 8px 20px var(--ps-glow); }
        .ps-second { border: 1.5px solid var(--pg-ring); color: var(--fg-111827, #111827); background: var(--bg-ffffff, #fff); }

        @container (min-width: 760px) {
          .ps-card { display: grid; grid-template-columns: minmax(0, 1fr) 360px; grid-template-rows: auto minmax(0, 1fr) auto auto; height: 480px; }
          .ps-frame { grid-column: 1; grid-row: 1 / -1; aspect-ratio: auto !important; height: 480px; max-height: none; }
          .ps-info { grid-column: 2; grid-row: 1 / 3; padding: 28px 26px 12px; gap: 14px; overflow-y: auto; }
          .ps-info h3 { font-size: 30px; }
          .ps-photos { grid-column: 2; grid-row: 3; padding: 0 26px; }
          .ps-label { display: block; margin-bottom: 8px; font-size: 11px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: var(--fg-9ca3af, #9ca3af); }
          .ps-actions { grid-column: 2; grid-row: 4; padding: 10px 26px 24px; }
          .ps-pill { right: 16px; bottom: 16px; padding: 9px 15px; font-size: 13px; }
          .ps-pill-text { display: inline; }
        }
        @keyframes psIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
        @keyframes psFade { from { opacity: 0; transform: scale(1.025); } to { opacity: 1; transform: none; } }
        @media (prefers-reduced-motion: reduce) { .ps-card, .ps-photo { animation: none; } }
      `}</style>
    </section>

    {/* Hors de la section : le survol d'un plein écran ne doit pas compter comme un survol de la vitrine. */}
    {overlay === 'viewer' && (
      <PhotoViewer photos={photos} index={index} title={item.title} onIndex={showPhoto} onClose={closeOverlay} />
    )}
    {overlay === 'compare' && pair && (
      <BeforeAfter photos={photos} initial={pair} title={item.title} onClose={closeOverlay} />
    )}
    </>
  );
}
