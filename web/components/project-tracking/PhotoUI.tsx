// web/components/project-tracking/PhotoUI.tsx
//
// v1.0 — 🆕 NOUVEAU : photos des relevés de suivi.
//   • PhotoPicker  : prise de photo / choix dans la galerie (mobile : l'appareil photo arrière s'ouvre),
//                    compression côté navigateur (≈1600 px, JPEG) AVANT l'envoi — 3 à 6 fois moins de
//                    données sur les réseaux mobiles lents —, envoi une par une, miniatures animées,
//                    suppression. Reste dans le plafond `maxPhotos` du modèle.
//   • PhotoGallery : miniatures cliquables + visionneuse plein écran (flèches, Échap, boutons).
//   Cartes/boutons dans le style du module (classes `pt-`), aucune <table>, aucune classe Tailwind.
//
'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { trackingApi, type PhotoRef } from '../../lib/project-tracking-api';
import { C, btnGhost } from './tracking-ui';

const MAX_SIDE = 1600;
const QUALITY = 0.82;
const MAX_RAW_BYTES = 8 * 1024 * 1024; // repli sans compression : on reste sous la limite serveur (10 Mo)

function PhotoStyles() {
  return (
    <style>{`
      .pt-photos{display:grid;gap:.55rem;grid-template-columns:repeat(auto-fill,minmax(88px,1fr))}
      .pt-photo{position:relative;aspect-ratio:1/1;border-radius:14px;overflow:hidden;border:1px solid ${C.border};
        background:${C.softer};box-shadow:0 1px 2px rgba(15,23,42,.06),0 6px 16px rgba(15,23,42,.08);
        animation:pt-photo-in .35s cubic-bezier(.22,1,.36,1) both}
      .pt-photo img{width:100%;height:100%;object-fit:cover;display:block}
      .pt-photo button.pt-photo-open{all:unset;position:absolute;inset:0;cursor:zoom-in}
      .pt-photo button.pt-photo-open:focus-visible{outline:3px solid #059669;outline-offset:-3px}
      .pt-photo-x{position:absolute;top:5px;right:5px;width:28px;height:28px;border-radius:99px;border:0;cursor:pointer;
        background:rgba(15,23,42,.72);color:#fff;font-size:.8rem;font-weight:900;display:grid;place-items:center;backdrop-filter:blur(2px)}
      .pt-photo-x:hover{background:#DC2626}
      .pt-photo-busy{position:absolute;inset:0;display:grid;place-items:center;background:rgba(255,255,255,.55);backdrop-filter:blur(1px)}
      .pt-spin{width:26px;height:26px;border-radius:50%;border:3px solid #BBF7D0;border-top-color:#059669;animation:pt-spin .8s linear infinite}
      .pt-photo-add{aspect-ratio:1/1;border-radius:14px;border:2px dashed ${C.border};background:${C.soft};color:${C.muted};
        display:grid;place-items:center;text-align:center;font-size:.72rem;font-weight:800;cursor:pointer;padding:.3rem;
        transition:border-color .2s,color .2s,transform .2s}
      .pt-photo-add:hover{border-color:#059669;color:#059669}
      .pt-photo-add:active{transform:scale(.97)}
      .pt-photo-add[aria-disabled="true"]{opacity:.55;pointer-events:none}
      .pt-lightbox{position:fixed;inset:0;z-index:1100;background:rgba(2,6,23,.92);display:grid;place-items:center;
        animation:pt-photo-fade .2s ease both;padding:3.2rem .5rem 3.5rem}
      .pt-lightbox img{max-width:100%;max-height:100%;object-fit:contain;border-radius:10px}
      .pt-lb-btn{position:absolute;border:0;cursor:pointer;color:#fff;background:rgba(255,255,255,.16);width:46px;height:46px;
        border-radius:99px;font-size:1.2rem;font-weight:900;display:grid;place-items:center;backdrop-filter:blur(4px)}
      .pt-lb-btn:hover{background:rgba(255,255,255,.3)}
      @keyframes pt-photo-in{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:none}}
      @keyframes pt-photo-fade{from{opacity:0}to{opacity:1}}
      @keyframes pt-spin{to{transform:rotate(360deg)}}
      @media(prefers-reduced-motion:reduce){.pt-photo,.pt-lightbox,.pt-spin{animation:none!important}}
    `}</style>
  );
}

/** Réduit la photo (côté long ≤ 1600 px) et la ré-encode en JPEG. Repli : fichier d'origine s'il est raisonnable. */
export async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) throw new Error('Ce fichier n’est pas une image.');
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = '#FFFFFF'; // les PNG transparents deviennent opaques en JPEG
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', QUALITY));
    if (!blob) throw new Error('encode');
    const name = (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg';
    return new File([blob], name, { type: 'image/jpeg' });
  } catch {
    if (file.size <= MAX_RAW_BYTES && /^image\/(jpeg|png|webp)$/.test(file.type)) return file;
    throw new Error('Photo illisible : essaie une autre image.');
  }
}

interface Pending { key: string; preview: string; error?: string }

export function PhotoPicker({
  initial, maxPhotos, disabled, onChange, onBusyChange,
}: {
  initial: PhotoRef[];
  maxPhotos: number;
  disabled?: boolean;
  onChange: (photos: PhotoRef[]) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [photos, setPhotos] = useState<PhotoRef[]>(initial);
  const [pending, setPending] = useState<Pending[]>([]);
  const [notice, setNotice] = useState('');
  const listRef = useRef<PhotoRef[]>(initial);
  const busyRef = useRef(false);
  const previewsRef = useRef<Set<string>>(new Set());

  // libère les aperçus locaux à la fermeture
  useEffect(() => {
    const previews = previewsRef.current;
    return () => { previews.forEach((u) => URL.revokeObjectURL(u)); previews.clear(); };
  }, []);

  const commit = useCallback((next: PhotoRef[]) => {
    listRef.current = next;
    setPhotos(next);
    onChange(next);
  }, [onChange]);

  async function onFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ''; // permet de re-choisir le même fichier
    if (files.length === 0 || busyRef.current) return;

    const room = Math.max(0, maxPhotos - listRef.current.length);
    const take = files.slice(0, room);
    setNotice(files.length > room ? `Maximum ${maxPhotos} photo${maxPhotos > 1 ? 's' : ''} par relevé : ${files.length - room} ignorée${files.length - room > 1 ? 's' : ''}.` : '');

    busyRef.current = true;
    onBusyChange?.(true);
    try {
      for (const file of take) {
        const key = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const preview = URL.createObjectURL(file);
        previewsRef.current.add(preview);
        setPending((p) => [...p, { key, preview }]);
        try {
          const small = await compressImage(file);
          const ref = await trackingApi.uploadPhoto(small);
          commit([...listRef.current, ref]);
          setPending((p) => p.filter((x) => x.key !== key));
          URL.revokeObjectURL(preview);
          previewsRef.current.delete(preview);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Envoi impossible.';
          setPending((p) => p.map((x) => (x.key === key ? { ...x, error: msg } : x)));
          setNotice(msg);
        }
      }
    } finally {
      busyRef.current = false;
      onBusyChange?.(false);
    }
  }

  function remove(id: string) {
    commit(listRef.current.filter((p) => p.id !== id));
  }

  const uploading = pending.some((p) => !p.error);
  const full = photos.length + pending.filter((p) => !p.error).length >= maxPhotos;

  return (
    <div>
      <PhotoStyles />
      <div style={{ fontSize: '.7rem', fontWeight: 800, letterSpacing: '.07em', textTransform: 'uppercase', color: C.muted, marginBottom: '.4rem' }}>
        Photos <span style={{ color: C.faint }}>({photos.length}/{maxPhotos})</span>
      </div>
      <div className="pt-photos">
        {photos.map((p) => (
          <div key={p.id} className="pt-photo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt="Photo du relevé" loading="lazy" />
            <button type="button" className="pt-photo-x" onClick={() => remove(p.id)} disabled={disabled || uploading}
              aria-label="Retirer cette photo">✕</button>
          </div>
        ))}
        {pending.map((p) => (
          <div key={p.key} className="pt-photo" title={p.error}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.preview} alt="Envoi en cours" />
            {p.error ? (
              <div className="pt-photo-busy" style={{ color: C.red, fontSize: '.7rem', fontWeight: 800, textAlign: 'center', padding: '.3rem' }}>
                Échec
                <button type="button" className="pt-photo-x"
                  onClick={() => setPending((x) => x.filter((y) => y.key !== p.key))} aria-label="Ignorer">✕</button>
              </div>
            ) : (
              <div className="pt-photo-busy"><span className="pt-spin" /></div>
            )}
          </div>
        ))}
        {!full ? (
          <label className="pt-photo-add" aria-disabled={disabled || uploading ? 'true' : 'false'}>
            <span>📷<br />Ajouter</span>
            <input type="file" accept="image/*" multiple hidden
              disabled={disabled || uploading} onChange={(e) => void onFiles(e)} />
          </label>
        ) : null}
      </div>
      {notice ? <div role="status" style={{ fontSize: '.76rem', color: C.amber, fontWeight: 700, marginTop: '.4rem' }}>{notice}</div> : null}
      <div style={{ fontSize: '.72rem', color: C.faint, marginTop: '.35rem' }}>
        Les photos sont réduites automatiquement avant l’envoi.
      </div>
    </div>
  );
}

export function PhotoGallery({ photos }: { photos: PhotoRef[] }) {
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    if (open === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null);
      if (e.key === 'ArrowRight') setOpen((i) => (i === null ? i : (i + 1) % photos.length));
      if (e.key === 'ArrowLeft') setOpen((i) => (i === null ? i : (i - 1 + photos.length) % photos.length));
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, photos.length]);

  if (photos.length === 0) return null;

  return (
    <div>
      <PhotoStyles />
      <div className="pt-photos">
        {photos.map((p, i) => (
          <div key={p.id} className="pt-photo" style={{ ['--d' as string]: `${i * 40}ms` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt={`Photo ${i + 1} sur ${photos.length}`} loading="lazy" />
            <button type="button" className="pt-photo-open" onClick={() => setOpen(i)} aria-label={`Agrandir la photo ${i + 1}`} />
          </div>
        ))}
      </div>

      {open !== null && photos[open] ? (
        <div className="pt-lightbox" role="dialog" aria-modal="true" aria-label="Visionneuse de photos"
          onClick={(e) => { if (e.target === e.currentTarget) setOpen(null); }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photos[open].url} alt={`Photo ${open + 1} sur ${photos.length}`} />
          <button type="button" className="pt-lb-btn" style={{ top: 10, right: 10 }} onClick={() => setOpen(null)} aria-label="Fermer">✕</button>
          {photos.length > 1 ? (
            <>
              <button type="button" className="pt-lb-btn" style={{ left: 10, top: '50%', transform: 'translateY(-50%)' }}
                onClick={() => setOpen((open - 1 + photos.length) % photos.length)} aria-label="Photo précédente">‹</button>
              <button type="button" className="pt-lb-btn" style={{ right: 10, top: '50%', transform: 'translateY(-50%)' }}
                onClick={() => setOpen((open + 1) % photos.length)} aria-label="Photo suivante">›</button>
            </>
          ) : null}
          <div style={{ position: 'absolute', bottom: 14, left: 0, right: 0, textAlign: 'center', color: '#E2E8F0', fontSize: '.8rem', fontWeight: 700 }}>
            {open + 1} / {photos.length}
            <a href={photos[open].url} target="_blank" rel="noopener noreferrer"
              style={{ ...btnGhost, display: 'inline-flex', marginLeft: '.8rem', minHeight: 34, padding: '0 .8rem', fontSize: '.75rem', background: 'rgba(255,255,255,.14)', color: '#fff', border: 0 }}>
              Ouvrir l’original
            </a>
          </div>
        </div>
      ) : null}
    </div>
  );
}
