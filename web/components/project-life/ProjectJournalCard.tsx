// web/components/project-life/ProjectJournalCard.tsx
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : JOURNAL d'avancement — fil d'actualités du projet (texte,
//   % d'avancement, photos) en cartes ombrées. Tout le monde lit (un membre ne voit que le publié) ; l'équipe
//   (`canWrite` : administrateurs et responsable du projet) publie, enregistre en brouillon, notifie les membres
//   (option) et supprime. Photos : même sélecteur que le suivi de projet (compression navigateur avant envoi).
//
'use client';

import { useState } from 'react';
import { projectLifeApi, type JournalEntry } from '../../lib/project-life-api';
import type { PhotoRef } from '../../lib/project-tracking-api';
import { PhotoGallery, PhotoPicker } from '../project-tracking/PhotoUI';
import { formatDate } from '../../lib/format';
import { errMsg, LifeStyles, useLoad } from './life-ui';

const MAX_PHOTOS = 6;

export function ProjectJournalCard({
  projectId,
  canWrite = false,
  onChanged,
}: {
  projectId: string;
  canWrite?: boolean;
  onChanged?: () => void;
}) {
  const { data, error, reload } = useLoad(() => projectLifeApi.journal(projectId), projectId);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [withProgress, setWithProgress] = useState(false);
  const [progress, setProgress] = useState(0);
  const [photos, setPhotos] = useState<PhotoRef[]>([]);
  const [uploading, setUploading] = useState(false);
  const [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);

  const done = () => { reload(); onChanged?.(); };

  const submit = (published: boolean) => {
    if (!body.trim()) { setFormError("Écrivez le texte de l'actualité."); return; }
    setBusy(true);
    setFormError(null);
    void projectLifeApi
      .createJournal(projectId, {
        title: title.trim() || null,
        body: body.trim(),
        progressPercent: withProgress ? progress : null,
        published,
        photoIds: photos.map((p) => p.id),
        notifyMembers: published && notify,
      })
      .then(() => {
        setTitle(''); setBody(''); setWithProgress(false); setProgress(0); setPhotos([]); setNotify(false);
        setFormKey((k) => k + 1);
        setOpen(false);
        done();
      })
      .catch((e: unknown) => setFormError(errMsg(e)))
      .finally(() => setBusy(false));
  };

  const act = (fn: () => Promise<unknown>) => {
    setBusy(true);
    setFormError(null);
    void fn().then(done).catch((e: unknown) => setFormError(errMsg(e))).finally(() => setBusy(false));
  };

  return (
    <div className="plf-card">
      <LifeStyles />
      <div className="plf-head">
        <span className="plf-title">Journal d&apos;avancement</span>
        {canWrite && (
          <button type="button" className="plf-btn primary" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? 'Fermer' : '+ Publier une actualité'}
          </button>
        )}
      </div>

      {canWrite && open && (
        <div className="plf-form">
          <input className="plf-input" placeholder="Titre (facultatif)" maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea className="plf-input" placeholder="Où en est le projet ? Ce qui a été fait, les difficultés, la suite…" maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} />
          <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', fontSize: '.8rem', fontWeight: 700 }}>
            <input type="checkbox" checked={withProgress} onChange={(e) => setWithProgress(e.target.checked)} />
            Mettre à jour l&apos;avancement du projet
          </label>
          {withProgress && (
            <label className="plf-label">
              Avancement : {progress} %
              <input type="range" min={0} max={100} step={5} value={progress} onChange={(e) => setProgress(Number(e.target.value))} />
            </label>
          )}
          <PhotoPicker key={formKey} initial={[]} maxPhotos={MAX_PHOTOS} disabled={busy} onChange={setPhotos} onBusyChange={setUploading} />
          <label style={{ display: 'flex', alignItems: 'center', gap: '.5rem', fontSize: '.8rem', fontWeight: 700 }}>
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
            Prévenir les membres (notification)
          </label>
          {formError && <div className="plf-err">{formError}</div>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem' }}>
            <button type="button" className="plf-btn good" disabled={busy || uploading} onClick={() => submit(true)}>Publier</button>
            <button type="button" className="plf-btn" disabled={busy || uploading} onClick={() => submit(false)}>Enregistrer en brouillon</button>
          </div>
        </div>
      )}

      {!open && formError && <div className="plf-err">{formError}</div>}
      {error && !data && <div className="plf-muted">{error}</div>}
      {!data && !error && <div className="plf-muted">Chargement du journal…</div>}
      {data && data.length === 0 && <div className="plf-muted">Aucune actualité pour le moment.</div>}

      {data && data.length > 0 && (
        <div className="plf-list">
          {data.map((e: JournalEntry) => (
            <article key={e.id} className="plf-row" style={{ alignItems: 'flex-start' }}>
              <div className="plf-row-main" style={{ flexBasis: '100%', display: 'grid', gap: '.4rem' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.4rem', alignItems: 'center' }}>
                  {e.title && <span className="plf-row-title">{e.title}</span>}
                  {e.progressPercent !== null && <span className="plf-chip" style={{ color: '#2563EB', background: 'rgba(37,99,235,.10)' }}>{e.progressPercent} %</span>}
                  {!e.published && <span className="plf-chip" style={{ color: '#64748B', background: 'rgba(100,116,139,.14)' }}>Brouillon</span>}
                </div>
                <div className="plf-row-sub">{e.author.name} · {formatDate(e.publishedAt ?? e.createdAt)}</div>
                <p style={{ margin: 0, fontSize: '.85rem', lineHeight: 1.55, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: 'var(--fg-1f2937, #1F2937)' }}>{e.body}</p>
                {e.photos.length > 0 && <PhotoGallery photos={e.photos.filter((p) => p.url).map((p) => ({ id: p.id, url: p.url as string }))} />}
              </div>
              {canWrite && (
                <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
                  {!e.published && (
                    <button type="button" className="plf-btn good" disabled={busy} onClick={() => act(() => projectLifeApi.updateJournal(e.id, { published: true }))}>Publier</button>
                  )}
                  <button
                    type="button"
                    className="plf-btn bad"
                    disabled={busy}
                    onClick={() => { if (window.confirm('Supprimer cette actualité ?')) act(() => projectLifeApi.deleteJournal(e.id)); }}
                  >
                    Supprimer
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
