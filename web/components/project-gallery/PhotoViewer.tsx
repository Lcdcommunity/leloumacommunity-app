// web/components/project-gallery/PhotoViewer.tsx
//
// v1.0 — 🆕 NOUVEAU (vitrine des projets) : photo en PLEIN ÉCRAN, entière. Glisser pour changer, pincer ou
//   double-toucher pour zoomer, déplacer la photo zoomée, glisser vers le bas pour fermer ; flèches et Échap au clavier.
//
'use client';

import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react';
import { formatDate } from '../../lib/format';
import { sizedUrl, ShowcasePhoto } from '../../lib/project-showcase';
import { Icon, Overlay, SmartImage, Thumbnails } from './gallery-ui';

const MAX_ZOOM = 4;
const TAP_ZOOM = 2.5;

type View = { s: number; x: number; y: number };
type Point = { x: number; y: number };

/** Zone tactile d'une photo (recréée à chaque photo : le zoom repart de zéro). */
function Stage({ photo, alt, onStep, onClose }: { photo: ShowcasePhoto; alt: string; onStep: (d: 1 | -1) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ s: 1, x: 0, y: 0 });
  const [drag, setDrag] = useState<Point | null>(null);
  const [touching, setTouching] = useState(false);
  const pointers = useRef(new Map<number, Point>());
  const start = useRef({ point: { x: 0, y: 0 }, view: { s: 1, x: 0, y: 0 } as View, distance: 0, time: 0, pinched: false });
  const lastTap = useRef(-1000);

  /** Coordonnées par rapport au centre de la zone. */
  const local = (p: Point): Point => {
    const r = ref.current?.getBoundingClientRect();
    return r ? { x: p.x - r.left - r.width / 2, y: p.y - r.top - r.height / 2 } : p;
  };
  const clamp = (v: View): View => {
    const s = Math.min(Math.max(v.s, 1), MAX_ZOOM);
    const maxX = ((s - 1) * (ref.current?.clientWidth ?? 0)) / 2;
    const maxY = ((s - 1) * (ref.current?.clientHeight ?? 0)) / 2;
    return { s, x: Math.min(Math.max(v.x, -maxX), maxX), y: Math.min(Math.max(v.y, -maxY), maxY) };
  };
  /** Zoom en gardant fixe le point visé. */
  const zoomAt = (from: View, s: number, at: Point): View => {
    const k = Math.min(Math.max(s, 1), MAX_ZOOM) / from.s;
    return clamp({ s: from.s * k, x: at.x - (at.x - from.x) * k, y: at.y - (at.y - from.y) * k });
  };
  const two = () => Array.from(pointers.current.values()).slice(0, 2);
  const spread = ([a, b]: Point[]) => Math.hypot(a.x - b.x, a.y - b.y);
  const middle = ([a, b]: Point[]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

  function down(e: ReactPointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    // Premier doigt posé : aucun autre contact n'est actif (écarte un contact dont la fin aurait été perdue).
    if (e.isPrimary) pointers.current.clear();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setTouching(true);
    if (pointers.current.size === 2) {
      start.current = { ...start.current, view, point: middle(two()), distance: spread(two()), pinched: true };
      setDrag(null);
    } else if (pointers.current.size === 1) {
      start.current = { point: { x: e.clientX, y: e.clientY }, view, distance: 0, time: e.timeStamp, pinched: false };
    }
  }

  function move(e: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = start.current;
    if (pointers.current.size >= 2 && s.distance > 0) {
      const mid = middle(two());
      const zoomed = zoomAt(s.view, (s.view.s * spread(two())) / s.distance, local(s.point));
      setView(clamp({ s: zoomed.s, x: zoomed.x + mid.x - s.point.x, y: zoomed.y + mid.y - s.point.y }));
      return;
    }
    const dx = e.clientX - s.point.x;
    const dy = e.clientY - s.point.y;
    if (s.view.s > 1) setView(clamp({ s: s.view.s, x: s.view.x + dx, y: s.view.y + dy }));
    else if (!s.pinched) setDrag(Math.abs(dx) > Math.abs(dy) ? { x: dx, y: 0 } : { x: 0, y: Math.max(dy, 0) });
  }

  function up(e: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(e.pointerId)) return;
    if (pointers.current.size === 1) {
      // Fin d'un pincement avec un doigt encore posé : il poursuit en déplacement.
      start.current = { ...start.current, point: two()[0], view, distance: 0 };
      return;
    }
    if (pointers.current.size > 0) return;
    setTouching(false);
    const s = start.current;
    const dx = e.clientX - s.point.x;
    const dy = e.clientY - s.point.y;
    setDrag(null);
    if (view.s < 1.03) setView({ s: 1, x: 0, y: 0 });
    if (e.type === 'pointercancel' || s.pinched) return;

    // Heure des gestes eux-mêmes : un téléphone lent ne fait pas rater le double toucher.
    const now = e.timeStamp;
    if (Math.abs(dx) < 8 && Math.abs(dy) < 8 && now - s.time < 300) {
      if (now - lastTap.current < 320) {
        setView((v) => (v.s > 1 ? { s: 1, x: 0, y: 0 } : zoomAt(v, TAP_ZOOM, local({ x: e.clientX, y: e.clientY }))));
        lastTap.current = -1000;
      } else lastTap.current = now;
      return;
    }
    if (s.view.s > 1) return;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy)) onStep(dx < 0 ? 1 : -1);
    else if (dy > 120 && dy > Math.abs(dx)) onClose();
  }

  function wheel(e: ReactWheelEvent) {
    const at = local({ x: e.clientX, y: e.clientY });
    setView((v) => zoomAt(v, v.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), at));
  }

  return (
    <div ref={ref} className="pv-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}>
      <div
        className="pv-move"
        style={{
          transform: `translate3d(${view.x + (drag?.x ?? 0)}px, ${view.y + (drag?.y ?? 0)}px, 0) scale(${view.s})`,
          transition: touching ? 'none' : 'transform .22s ease',
          opacity: drag?.y ? Math.max(1 - drag.y / 400, 0.4) : 1,
        }}
      >
        <SmartImage key={photo.url} url={photo.url} size="full" alt={alt} className="pv-img" />
      </div>
    </div>
  );
}

export function PhotoViewer({ photos, index, title, onIndex, onClose }: {
  photos: ShowcasePhoto[];
  index: number;
  title: string;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const photo = photos[index];
  const step = (d: 1 | -1) => onIndex((index + d + photos.length) % photos.length);
  if (!photo) return null;
  const many = photos.length > 1;

  return (
    <Overlay label={title} onClose={onClose} onKey={(k) => { if (k === 'ArrowRight') step(1); if (k === 'ArrowLeft') step(-1); }}>
      {(close) => (
        <>
          <div className="pv-back" style={{ backgroundImage: `url("${sizedUrl(photo.url, 'thumb')}")` }} />
          {many && photos.length <= 14 && (
            <div className="pv-segments">{photos.map((p, i) => <i key={p.url} className={i <= index ? 'on' : ''} />)}</div>
          )}
          <div className="pg-top">
            <span>{`Photo ${index + 1} sur ${photos.length}`}</span>
            <button type="button" className="pg-round" onClick={close} aria-label="Fermer"><Icon name="close" size={20} stroke={2.4} /></button>
          </div>

          <div className="pv-body">
            <Stage key={photo.url} photo={photo} alt={photo.caption || title} onStep={step} onClose={close} />
            {many && (
              <>
                <button type="button" className="pg-round pv-arrow pv-prev" onClick={() => step(-1)} aria-label="Photo précédente"><Icon name="left" size={20} /></button>
                <button type="button" className="pg-round pv-arrow pv-next" onClick={() => step(1)} aria-label="Photo suivante"><Icon name="right" size={20} /></button>
              </>
            )}
          </div>

          <div className="pv-foot">
            <div className="pv-title" translate="no">{title}</div>
            {(photo.caption || photo.takenAt) && (
              <div className="pv-caption">
                {photo.caption && <span translate="no">{photo.caption}</span>}
                {photo.takenAt && <span className="pv-date">{formatDate(photo.takenAt)}</span>}
              </div>
            )}
            {many && <div className="pv-strip"><Thumbnails photos={photos} index={index} onSelect={onIndex} dark /></div>}
            <div className="pv-hint pv-touch">Glissez pour changer · pincez pour zoomer</div>
            <div className="pv-hint pv-mouse">Flèches pour changer · double-clic pour zoomer</div>
          </div>

          <style>{`
            .pv-back { position: absolute; inset: -40px; background-position: center; background-size: cover; filter: blur(46px) brightness(.26); pointer-events: none; }
            .pv-segments { position: relative; z-index: 2; display: flex; gap: 5px; padding: calc(env(safe-area-inset-top) + 12px) 14px 0; }
            .pv-segments i { flex: 1; height: 3px; border-radius: 9px; background: rgba(255,255,255,.26); transition: background .25s; }
            .pv-segments i.on { background: #fff; }
            .pv-segments + .pg-top { padding-top: 12px; }
            .pv-body { position: relative; flex: 1; min-height: 0; }
            .pv-stage { position: absolute; inset: 0; overflow: hidden; touch-action: none; user-select: none; cursor: grab; }
            .pv-move { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; will-change: transform; }
            .pv-img { width: 100%; height: 100%; object-fit: contain; pointer-events: none; }
            .pv-body .pv-arrow { position: absolute; top: 50%; margin-top: -21px; z-index: 2; background: rgba(15,23,42,.6); }
            .pv-body .pv-arrow:hover { background: rgba(15,23,42,.85); }
            .pv-prev { left: 14px; } .pv-next { right: 14px; }
            .pv-foot { position: relative; z-index: 2; padding: 12px 18px 16px; }
            .pv-title { font-family: 'Cormorant Garamond', serif; font-size: 20px; font-weight: 700; line-height: 1.2; overflow-wrap: anywhere; }
            .pv-caption { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 6px; font-size: 13px; color: rgba(255,255,255,.84); max-height: 62px; overflow-y: auto; }
            .pv-date { color: rgba(255,255,255,.6); font-weight: 600; }
            .pv-strip { margin-top: 10px; display: flex; justify-content: center; }
            .pv-hint { text-align: center; font-size: 11.5px; color: rgba(255,255,255,.55); }
            .pv-mouse { display: none; }
            @media (hover: hover) and (pointer: fine) { .pv-touch { display: none; } .pv-mouse { display: block; } }
            @media (hover: none) { .pv-body .pv-arrow { display: none; } }
            @media (max-height: 560px) { .pv-strip, .pv-hint { display: none; } .pv-foot { padding: 6px 18px 8px; } .pv-title { font-size: 15px; } }
            @media (min-width: 900px) { .pv-foot { text-align: center; } .pv-caption { justify-content: center; } }
          `}</style>
        </>
      )}
    </Overlay>
  );
}
