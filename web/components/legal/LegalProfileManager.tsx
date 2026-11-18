// web/components/legal/LegalProfileManager.tsx
//
// v1.0 — 🆕 NOUVEAU : écran de gestion du profil légal d'une association (chargement, enregistrement,
//   aperçu public). Les routes sont injectées par la page (super admin → sa propre association ;
//   Grand Chef → l'association choisie). Chargement en chaîne de promesses (règle ESLint
//   react-hooks/set-state-in-effect).
//
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  toLegalForm, toLegalPayload,
  type LegalAdminView, type LegalBundle, type LegalFields, type LegalProfileForm, emptyLegalForm,
} from '../../lib/legal-api';
import { LegalPreviewModal, LegalProfileEditor, LEGAL_EDITOR_CSS } from './LegalProfileEditor';

export interface LegalManagerApi {
  load: () => Promise<LegalAdminView>;
  save: (body: Record<string, unknown>) => Promise<LegalAdminView>;
  preview: (body: Record<string, unknown>) => Promise<LegalBundle>;
}

export function LegalProfileManager({ api, intro }: { api: LegalManagerApi; intro?: string }) {
  const [form, setForm] = useState<LegalProfileForm>(emptyLegalForm());
  const [fallbacks, setFallbacks] = useState<Partial<Record<keyof LegalFields, string>>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [bundle, setBundle] = useState<LegalBundle | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .load()
      .then((v) => {
        if (!alive) return;
        setForm(toLegalForm(v.profile));
        setFallbacks(v.fallbacks ?? {});
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setLoadError(e instanceof Error ? e.message : 'Chargement impossible.');
        setLoading(false);
      });
    return () => { alive = false; };
    // `api` est recréé à chaque rendu par la page : on ne recharge qu'au montage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onChange = useCallback((next: LegalProfileForm) => {
    setForm(next);
    setDirty(true);
    setNotice(null);
  }, []);

  const save = () => {
    setSaving(true);
    setNotice(null);
    api
      .save(toLegalPayload(form))
      .then((v) => {
        setForm(toLegalForm(v.profile));
        setFallbacks(v.fallbacks ?? {});
        setDirty(false);
        setNotice({ ok: true, text: 'Enregistré. Les pages publiques sont à jour.' });
      })
      .catch((e: unknown) => setNotice({ ok: false, text: e instanceof Error ? e.message : "Échec de l'enregistrement." }))
      .finally(() => setSaving(false));
  };

  const openPreview = () => {
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewError(null);
    setBundle(null);
    api
      .preview(toLegalPayload(form))
      .then((b) => setBundle(b))
      .catch((e: unknown) => setPreviewError(e instanceof Error ? e.message : "Aperçu impossible."))
      .finally(() => setPreviewLoading(false));
  };

  if (loading) return <p style={{ padding: '1.5rem' }}>Chargement…</p>;
  if (loadError) return <p style={{ padding: '1.5rem', color: '#B91C1C', fontWeight: 600 }}>{loadError}</p>;

  return (
    <div style={{ maxWidth: 860, margin: '0 auto', padding: 'clamp(.75rem, 3vw, 2rem)', paddingBottom: '7rem' }}>
      <style>{LEGAL_EDITOR_CSS}{`
        .lgm-bar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; display: flex; gap: .6rem; justify-content: center; padding: .75rem 1rem calc(.75rem + env(safe-area-inset-bottom)); background: var(--bg-ffffff, #fff); border-top: 1px solid var(--bd-e2e8f0, #E2E8F0); box-shadow: 0 -8px 24px rgba(15,23,42,.08); }
        .lgm-bar .lge-btn { flex: 1; max-width: 260px; }
        @media (min-width: 900px) { .lgm-bar { left: 260px; } }
      `}</style>

      {intro && <p style={{ margin: '0 0 1rem', fontSize: '.9rem', lineHeight: 1.6, color: 'var(--fg-475569, #475569)' }}>{intro}</p>}
      {notice && (
        <div role="status" style={{ margin: '0 0 1rem', padding: '.7rem .9rem', borderRadius: 12, fontWeight: 600, fontSize: '.88rem', background: notice.ok ? 'var(--bg-ecfdf5, #ECFDF5)' : 'var(--bg-fef2f2, #FEF2F2)', color: notice.ok ? 'var(--fg-047857, #047857)' : 'var(--fg-b91c1c, #B91C1C)', border: `1px solid ${notice.ok ? 'var(--bd-a7f3d0, #A7F3D0)' : 'var(--bd-fecaca, #FECACA)'}` }}>
          {notice.text}
        </div>
      )}

      <LegalProfileEditor value={form} onChange={onChange} fallbacks={fallbacks} />

      <div className="lgm-bar">
        <button type="button" className="lge-btn soft" onClick={openPreview} disabled={saving}>👁 Aperçu</button>
        <button type="button" className="lge-btn primary" onClick={save} disabled={saving || !dirty}>
          {saving ? 'Enregistrement…' : dirty ? 'Enregistrer' : 'À jour'}
        </button>
      </div>

      <LegalPreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} loading={previewLoading} error={previewError} bundle={bundle} />
    </div>
  );
}
