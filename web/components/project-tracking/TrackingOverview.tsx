// web/components/project-tracking/TrackingOverview.tsx
//
// v1.0 — 🆕 NOUVEAU : liste des projets suivis (cartes). Même écran pour les 3 rôles :
//   • member / admin : accès aux fiches (saisie pour le membre, consultation pour l'admin),
//   • super-admin    : en plus, activation du suivi sur un projet, désactivation / retrait,
//                      lien vers la gestion des modèles de fiche.
//
'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { trackingApi, type OverviewItem, type ProjectLite, type TemplateItem } from '../../lib/project-tracking-api';
import {
  Bar, Badge, C, EmptyState, ErrorBox, SkeletonList, TrackingStyles, btnGhost, btnPrimary, inputStyle, labelStyle,
  trackingBase, type TrackingRole,
} from './tracking-ui';

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Erreur inattendue.');

export function TrackingOverview({ role }: { role: TrackingRole }) {
  const base = trackingBase(role);
  const isSuper = role === 'super-admin';
  const [items, setItems] = useState<OverviewItem[] | null>(null);
  const [error, setError] = useState('');
  const [showActivate, setShowActivate] = useState(false);

  // (chaîne de promesses plutôt qu'async/await : évite l'erreur ESLint react-hooks/set-state-in-effect)
  const load = useCallback((): Promise<void> => {
    return trackingApi.overview()
      .then((r) => { setItems(r.items); setError(''); })
      .catch((e: unknown) => { setError(errMsg(e)); setItems((cur) => cur ?? []); });
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function toggle(it: OverviewItem) {
    try {
      await trackingApi.setActive(it.projectId, !it.isActive);
      await load();
    } catch (e) { setError(errMsg(e)); }
  }

  async function remove(it: OverviewItem) {
    if (!window.confirm(`Retirer le suivi du projet « ${it.project.title} » ? (possible seulement s'il n'a aucune fiche)`)) return;
    try {
      await trackingApi.removeFollowUp(it.projectId);
      await load();
    } catch (e) { setError(errMsg(e)); }
  }

  return (
    <div className="pt-wrap">
      <TrackingStyles />

      <div className="pt-card" style={{ background: 'linear-gradient(135deg,#064E3B,#059669 60%,#34D399)', border: 'none', color: '#fff' }}>
        <div className="pt-between">
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '.7rem', fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase', opacity: 0.85 }}>Suivi de projets</div>
            <h1 style={{ margin: '.2rem 0 0', fontSize: 'clamp(1.25rem,4.5vw,1.7rem)', fontWeight: 900, lineHeight: 1.2 }}>
              Fiches de suivi 🌱
            </h1>
            <p style={{ margin: '.45rem 0 0', fontSize: '.86rem', opacity: 0.92, maxWidth: 560 }}>
              {role === 'member'
                ? 'Renseigne les fiches et les relevés des projets suivis dans ton antenne.'
                : 'Consulte l’avancement des fiches de suivi saisies par les membres.'}
            </p>
          </div>
          <span style={{ fontSize: '2.6rem', lineHeight: 1 }} aria-hidden="true">🌳</span>
        </div>
        {isSuper ? (
          <div className="pt-row" style={{ marginTop: '.9rem' }}>
            <button type="button" onClick={() => setShowActivate((s) => !s)}
              style={{ ...btnGhost, background: 'rgba(255,255,255,.16)', color: '#fff', border: '1px solid rgba(255,255,255,.4)' }}>
              {showActivate ? 'Fermer' : '➕ Activer le suivi sur un projet'}
            </button>
            <Link href={`${base}/templates`}
              style={{ ...btnGhost, background: 'rgba(255,255,255,.16)', color: '#fff', border: '1px solid rgba(255,255,255,.4)' }}>
              🧩 Modèles de fiche
            </Link>
          </div>
        ) : null}
      </div>

      {isSuper && showActivate ? <ActivatePanel onDone={() => { setShowActivate(false); void load(); }} /> : null}

      {error ? <ErrorBox message={error} onRetry={() => void load()} /> : null}

      {items === null ? (
        <SkeletonList count={3} height={150} />
      ) : items.length === 0 && !error ? (
        <EmptyState
          title="Aucun projet suivi pour le moment"
          text={isSuper
            ? 'Active le suivi sur un projet pour que les membres puissent saisir leurs fiches.'
            : 'Dès qu’un projet sera suivi par fiches, il apparaîtra ici.'} />
      ) : (
        <div className="pt-grid">
          {items.map((it, i) => {
            const pct = it.stats.total > 0 ? Math.round((it.stats.completed / it.stats.total) * 100) : 0;
            return (
              <div key={it.id} className="pt-card" style={{ ['--d' as string]: `${Math.min(i, 8) * 60}ms`, display: 'grid', gap: '.7rem', opacity: it.isActive ? 1 : 0.75 }}>
                <Link href={`${base}/projet/${it.projectId}`} className="pt-lift" style={{ display: 'grid', gap: '.7rem' }}>
                  <div className="pt-between">
                    <div style={{ minWidth: 0 }}>
                      <div className="pt-clamp" style={{ fontWeight: 900, color: C.text, fontSize: '1.02rem' }}>{it.project.title}</div>
                      <div style={{ color: C.muted, fontSize: '.78rem', marginTop: '.15rem', overflowWrap: 'anywhere' }}>
                        {it.name}{it.project.locationText ? ` · ${it.project.locationText}` : ''}
                      </div>
                    </div>
                    {!it.isActive ? <Badge>Désactivé</Badge> : null}
                  </div>
                  <div className="pt-row">
                    <Badge tone="good">{it.stats.total} {it.subjectLabel.toLowerCase()}{it.stats.total > 1 ? 's' : ''}</Badge>
                    {it.stats.overdue > 0 ? <Badge tone="bad">⏰ {it.stats.overdue} en retard</Badge> : null}
                    {it.stats.completed > 0 ? <Badge tone="good">✓ {it.stats.completed} terminée{it.stats.completed > 1 ? 's' : ''}</Badge> : null}
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.7rem', color: C.muted, marginBottom: '.25rem', fontWeight: 700 }}>
                      <span>Fiches terminées</span><span>{pct}%</span>
                    </div>
                    <Bar value={it.stats.completed} max={it.stats.total} />
                  </div>
                </Link>
                {isSuper ? (
                  <div className="pt-row">
                    <button type="button" style={{ ...btnGhost, minHeight: 38, padding: '.4rem .8rem', fontSize: '.78rem' }} onClick={() => void toggle(it)}>
                      {it.isActive ? 'Désactiver' : 'Réactiver'}
                    </button>
                    {it.stats.total === 0 ? (
                      <button type="button" style={{ ...btnGhost, minHeight: 38, padding: '.4rem .8rem', fontSize: '.78rem', color: C.red }} onClick={() => void remove(it)}>
                        Retirer
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Activation (super admin) ────────────────────────────────────────────────

function ActivatePanel({ onDone }: { onDone: () => void }) {
  const [projects, setProjects] = useState<ProjectLite[] | null>(null);
  const [templates, setTemplates] = useState<TemplateItem[] | null>(null);
  const [projectId, setProjectId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [p, t] = await Promise.all([trackingApi.availableProjects(), trackingApi.templates()]);
        if (!alive) return;
        setProjects(p.items);
        const active = t.items.filter((x) => x.isActive);
        setTemplates(active);
        if (active.length === 1) setTemplateId(active[0].id);
      } catch (e) {
        if (alive) { setError(errMsg(e)); setProjects([]); setTemplates([]); }
      }
    })();
    return () => { alive = false; };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!projectId || !templateId || busy) return;
    setBusy(true);
    setError('');
    try {
      await trackingApi.activate(projectId, { templateId });
      onDone();
    } catch (err) {
      setError(errMsg(err));
      setBusy(false);
    }
  }

  const loading = projects === null || templates === null;

  return (
    <form className="pt-card pt-form" onSubmit={submit}>
      <div style={{ fontWeight: 900, color: C.text }}>Activer le suivi sur un projet</div>
      {loading ? <div className="pt-skel" style={{ height: 90 }} /> : (
        <>
          <div className="pt-2col">
            <div>
              <label htmlFor="pt-act-project" style={labelStyle}>Projet</label>
              <select id="pt-act-project" style={inputStyle} value={projectId} onChange={(e) => setProjectId(e.target.value)} required>
                <option value="">— Choisir un projet —</option>
                {projects!.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="pt-act-template" style={labelStyle}>Modèle de fiche</label>
              <select id="pt-act-template" style={inputStyle} value={templateId} onChange={(e) => setTemplateId(e.target.value)} required>
                <option value="">— Choisir un modèle —</option>
                {templates!.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
          </div>
          {projects!.length === 0 ? (
            <div style={{ fontSize: '.82rem', color: C.muted }}>Tous les projets en cours ont déjà un suivi (ou aucun projet n’existe).</div>
          ) : null}
          <div style={{ fontSize: '.76rem', color: C.muted }}>
            La configuration du modèle est copiée sur le projet : modifier le modèle plus tard ne change pas les fiches existantes.
          </div>
        </>
      )}
      {error ? <div role="alert" style={{ color: C.red, fontSize: '.86rem', fontWeight: 700 }}>{error}</div> : null}
      <div className="pt-row" style={{ justifyContent: 'flex-end' }}>
        <button type="submit" style={{ ...btnPrimary, opacity: busy || !projectId || !templateId ? 0.6 : 1 }} disabled={busy || !projectId || !templateId}>
          {busy ? 'Activation…' : 'Activer le suivi'}
        </button>
      </div>
    </form>
  );
}
