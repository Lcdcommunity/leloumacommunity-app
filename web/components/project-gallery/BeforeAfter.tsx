// web/components/project-gallery/BeforeAfter.tsx
//
// v1.0 — 🆕 NOUVEAU (vitrine des projets) : comparaison « Avant / Après » d'un projet — curseur à glisser ou
//   photos côte à côte (entières, pour des cadrages différents). Le couple proposé peut être changé à l'écran.
//
'use client';

import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { formatDate } from '../../lib/format';
import { BeforeAfterPair, ShowcasePhoto } from '../../lib/project-showcase';
import { Icon, Overlay, SmartImage, Thumbnails } from './gallery-ui';

type Side = 'before' | 'after';

function Tag({ side, photo }: { side: Side; photo: ShowcasePhoto }) {
  return (
    <span className={`ba-tag ba-${side}`}>
      <b>{side === 'before' ? 'Avant' : 'Après'}</b>
      {photo.takenAt && <small>{formatDate(photo.takenAt)}</small>}
    </span>
  );
}

export function BeforeAfter({ photos, initial, title, onClose }: {
  photos: ShowcasePhoto[];
  initial: BeforeAfterPair;
  title: string;
  onClose: () => void;
}) {
  const [pair, setPair] = useState<BeforeAfterPair>(initial);
  const [mode, setMode] = useState<'slide' | 'side'>('slide');
  const [picking, setPicking] = useState<Side>('before');
  const [position, setPosition] = useState(50);
  const stage = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const before = photos[pair.before];
  const after = photos[pair.after];
  if (!before || !after) return null;

  const follow = (clientX: number) => {
    const r = stage.current?.getBoundingClientRect();
    if (r && r.width) setPosition(Math.min(Math.max(((clientX - r.left) / r.width) * 100, 0), 100));
  };
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragging.current = true;
    follow(e.clientX);
  };
  const choose = (i: number) => {
    // Choisir la photo de l'autre côté revient à échanger les deux.
    setPair((p) => {
      const other: Side = picking === 'before' ? 'after' : 'before';
      return { ...p, [picking]: i, [other]: p[other] === i ? p[picking] : p[other] };
    });
  };

  return (
    <Overlay
      label={title}
      onClose={onClose}
      onKey={(k) => {
        if (k === 'ArrowRight') setPosition((v) => Math.min(v + 5, 100));
        if (k === 'ArrowLeft') setPosition((v) => Math.max(v - 5, 0));
      }}
    >
      {(close) => (
        <>
          <div className="pg-top">
            <div className="ba-head">
              <span>Avant / Après</span>
              <small translate="no">{title}</small>
            </div>
            <button type="button" className="pg-round" onClick={close} aria-label="Fermer"><Icon name="close" size={20} stroke={2.4} /></button>
          </div>

          <div className="ba-modes">
            <button type="button" className={mode === 'slide' ? 'on' : ''} onClick={() => setMode('slide')} aria-pressed={mode === 'slide'}>Glisser</button>
            <button type="button" className={mode === 'side' ? 'on' : ''} onClick={() => setMode('side')} aria-pressed={mode === 'side'}>Côte à côte</button>
          </div>

          {mode === 'slide' ? (
            <div className="ba-body">
              <div
                ref={stage}
                className="ba-stage"
                role="slider"
                tabIndex={0}
                aria-label="Comparer les deux photos"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(position)}
                onPointerDown={down}
                onPointerMove={(e) => { if (dragging.current) follow(e.clientX); }}
                onPointerUp={() => { dragging.current = false; }}
                onPointerCancel={() => { dragging.current = false; }}
              >
                <SmartImage key={after.url} url={after.url} size="full" className="ba-img" />
                <div className="ba-clip" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
                  <SmartImage key={before.url} url={before.url} size="full" className="ba-img" />
                </div>
                <div className="ba-line" style={{ left: `${position}%` }}><span><Icon name="compare" size={20} stroke={2.4} /></span></div>
                <Tag side="before" photo={before} />
                <Tag side="after" photo={after} />
              </div>
            </div>
          ) : (
            <div className="ba-body ba-sides">
              {([['before', before], ['after', after]] as const).map(([side, photo]) => (
                <figure key={side}>
                  <SmartImage key={photo.url} url={photo.url} size="full" className="ba-whole" alt={photo.caption || title} />
                  <Tag side={side} photo={photo} />
                </figure>
              ))}
            </div>
          )}

          <div className="ba-pick">
            <div className="ba-chips">
              <button type="button" className={picking === 'before' ? 'on' : ''} onClick={() => setPicking('before')} aria-pressed={picking === 'before'}>Choisir « Avant »</button>
              <button type="button" className={picking === 'after' ? 'on' : ''} onClick={() => setPicking('after')} aria-pressed={picking === 'after'}>Choisir « Après »</button>
            </div>
            <div className="ba-strip"><Thumbnails photos={photos} index={pair[picking]} onSelect={choose} dark /></div>
          </div>

          <style>{`
            .ba-head { display: flex; flex-direction: column; min-width: 0; }
            .ba-head span { font-size: 15px; }
            .ba-head small { font-weight: 500; opacity: .7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .ba-modes, .ba-chips { display: flex; gap: 6px; justify-content: center; padding: 0 14px 10px; flex-wrap: wrap; }
            .ba-modes button, .ba-chips button { border: 1px solid rgba(255,255,255,.22); background: transparent; color: #fff; border-radius: 99px; padding: 8px 16px; font: 700 12.5px 'DM Sans', sans-serif; cursor: pointer; transition: background .2s, color .2s; }
            .ba-modes button.on, .ba-chips button.on { background: #fff; color: #0f172a; border-color: #fff; }
            .ba-body { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 0 10px; }
            .ba-stage { position: relative; width: 100%; max-width: 980px; height: 100%; max-height: 135vw; border-radius: 18px; overflow: hidden; touch-action: none; user-select: none; cursor: ew-resize; background: #111827; }
            .ba-stage:focus-visible { outline: 2px solid #fff; }
            .ba-img, .ba-clip { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
            .ba-line { position: absolute; top: 0; bottom: 0; width: 3px; margin-left: -1.5px; background: #fff; box-shadow: 0 0 14px rgba(0,0,0,.45); pointer-events: none; }
            .ba-line span { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 44px; height: 44px; border-radius: 50%; background: #fff; color: #0f172a; display: grid; place-items: center; }
            .ba-tag { position: absolute; top: 12px; display: flex; flex-direction: column; background: rgba(15,23,42,.66); border-radius: 12px; padding: 6px 12px; font-size: 12.5px; pointer-events: none; }
            .ba-tag small { font-size: 10.5px; opacity: .75; }
            .ba-tag.ba-before { left: 12px; }
            .ba-tag.ba-after { right: 12px; align-items: flex-end; }
            .ba-sides { flex-direction: column; gap: 8px; }
            .ba-sides figure { position: relative; flex: 1; width: 100%; min-height: 0; min-width: 0; margin: 0; background: #111827; border-radius: 16px; overflow: hidden; }
            .ba-whole { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
            .ba-sides .ba-tag.ba-after { left: 12px; right: auto; align-items: flex-start; }
            .ba-pick { padding: 10px 14px 6px; }
            .ba-chips { padding-bottom: 8px; }
            .ba-strip { display: flex; justify-content: center; }
            @media (orientation: landscape) { .ba-sides { flex-direction: row; } .ba-sides figure { height: 100%; } .ba-stage { max-height: 100%; } }
            @media (max-height: 560px) { .ba-pick { display: none; } .ba-modes { padding-bottom: 6px; } }
          `}</style>
        </>
      )}
    </Overlay>
  );
}
