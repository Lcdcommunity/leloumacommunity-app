// web/components/showcase/ShowcaseManager.tsx
//
// v1.1 — 📷 Indique les projets SANS photo (pastille « Sans photo ») : la vitrine n'affiche que de vraies photos.
//
// v1.0 — 🆕 NOUVEAU : gestion de la vitrine publique des projets par le super admin. Choisit ce que la page
//   d'accueil de SON association montre : automatique (projets publics aux statuts choisis) ou manuel
//   (sélection projet par projet), nombre maximum, activation — et fait vivre les STATUTS (Proposé → Validé
//   → En cours → Terminé…) via ProjectStatusActions, avec effet immédiat sur la vitrine.
//   Cartes ombrées uniquement (jamais de <table>), styles `sm-`, thème sombre via variables CSS, mobile d'abord.
//
'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  showcaseAdminApi,
  type ShowcaseAdminView,
  type ShowcaseMode,
  type ShowcaseSettings,
} from '../../lib/showcase-api';
import { ProjectStatusActions } from '../projects/ProjectStatusActions';
import { projectStatusStyle } from '../projects/project-status';
import type { ProjectStatus } from '../../types/project';

export function ShowcaseManager() {
  const [view, setView] = useState<ShowcaseAdminView | null>(null);
  const [draft, setDraft] = useState<Omit<ShowcaseSettings, 'projectIds'> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const apply = useCallback((v: ShowcaseAdminView) => {
    setView(v);
    setDraft({ enabled: v.settings.enabled, mode: v.settings.mode, statuses: v.settings.statuses, maxItems: v.settings.maxItems });
  }, []);

  const reload = useCallback(() => {
    void showcaseAdminApi
      .load()
      .then(apply)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Chargement impossible.'));
  }, [apply]);

  useEffect(() => {
    let off = false;
    void showcaseAdminApi
      .load()
      .then((v) => { if (!off) apply(v); })
      .catch((e: unknown) => { if (!off) setError(e instanceof Error ? e.message : 'Chargement impossible.'); });
    return () => { off = true; };
  }, [apply]);

  const flash = (m: string) => { setNotice(m); window.setTimeout(() => setNotice(null), 3000); };

  const save = () => {
    if (!draft) return;
    setBusy('save');
    setError(null);
    void showcaseAdminApi
      .saveSettings(draft)
      .then((v) => { apply(v); flash('Vitrine mise à jour.'); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Enregistrement impossible.'))
      .finally(() => setBusy(null));
  };

  const toggle = (id: string, selected: boolean) => {
    setBusy(id);
    setError(null);
    void showcaseAdminApi
      .setSelected(id, selected)
      .then(apply)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Action impossible.'))
      .finally(() => setBusy(null));
  };

  const toggleStatus = (value: string) => {
    if (!draft) return;
    const has = draft.statuses.includes(value);
    setDraft({ ...draft, statuses: has ? draft.statuses.filter((s) => s !== value) : [...draft.statuses, value] });
  };

  if (!view || !draft) {
    return (
      <div className="sm-wrap">
        <style>{CSS}</style>
        {error ? <div className="sm-err">{error}</div> : <div className="sm-skel" aria-hidden="true" />}
      </div>
    );
  }

  const shownCount = view.projects.filter((p) => p.shown).length;
  const dirty =
    draft.enabled !== view.settings.enabled ||
    draft.mode !== view.settings.mode ||
    draft.maxItems !== view.settings.maxItems ||
    draft.statuses.slice().sort().join() !== view.settings.statuses.slice().sort().join();

  return (
    <div className="sm-wrap">
      <style>{CSS}</style>

      <div className="sm-hero">
        <div>
          <h2 className="sm-h">Vitrine publique des projets</h2>
          <p className="sm-sub">
            Les projets affichés sur la page d&apos;accueil de votre association. Changez le statut d&apos;un projet (validé, en cours,
            terminé…) : la vitrine suit automatiquement.
          </p>
        </div>
        <div className="sm-count"><b>{shownCount}</b><span>affiché{shownCount > 1 ? 's' : ''}</span></div>
      </div>

      {error && <div className="sm-err" role="alert">{error}</div>}
      {notice && <div className="sm-ok" role="status">{notice}</div>}

      <section className="sm-card">
        <div className="sm-row">
          <div>
            <div className="sm-t">Afficher « Nos projets » sur l&apos;accueil</div>
            <div className="sm-d">Désactivée, la section disparaît de la page publique.</div>
          </div>
          <button type="button" className={`sm-switch ${draft.enabled ? 'on' : ''}`} aria-pressed={draft.enabled} onClick={() => setDraft({ ...draft, enabled: !draft.enabled })}>
            <i />
          </button>
        </div>

        <div className="sm-modes" role="radiogroup" aria-label="Mode de sélection">
          {([
            ['AUTO', '⚡ Automatique', 'Tous les projets publics aux statuts choisis.'],
            ['MANUAL', '🎯 Sélection manuelle', 'Vous choisissez les projets un par un.'],
          ] as Array<[ShowcaseMode, string, string]>).map(([m, t, d]) => (
            <button key={m} type="button" role="radio" aria-checked={draft.mode === m} className={`sm-mode ${draft.mode === m ? 'on' : ''}`} onClick={() => setDraft({ ...draft, mode: m })}>
              <b>{t}</b><span>{d}</span>
            </button>
          ))}
        </div>

        {draft.mode === 'AUTO' && (
          <div className="sm-block">
            <div className="sm-t">Statuts affichés</div>
            <div className="sm-chips">
              {view.statuses.map((s) => {
                const on = draft.statuses.includes(s.value);
                const st = projectStatusStyle(s.value);
                return (
                  <button key={s.value} type="button" aria-pressed={on} className={`sm-chip ${on ? 'on' : ''}`}
                    style={on ? { color: st.color, background: st.bg, borderColor: st.border } : undefined}
                    onClick={() => toggleStatus(s.value)}>
                    {on ? '✓ ' : ''}{s.label}
                  </button>
                );
              })}
            </div>
            <div className="sm-d">Seuls les projets marqués « visibles par les membres » sont publiés. Aucun montant n&apos;est jamais exposé.</div>
          </div>
        )}

        <div className="sm-block">
          <label className="sm-t" htmlFor="sm-max">Nombre maximum de projets : <b>{draft.maxItems}</b></label>
          <input id="sm-max" type="range" min={1} max={24} value={draft.maxItems} className="sm-range"
            onChange={(e) => setDraft({ ...draft, maxItems: Number(e.target.value) })} />
        </div>

        <div className="sm-actions">
          <button type="button" className="sm-btn" disabled={!dirty || busy === 'save'} onClick={save}>
            {busy === 'save' ? 'Enregistrement…' : 'Enregistrer les réglages'}
          </button>
          <Link href="/" className="sm-link" target="_blank">Voir la page d&apos;accueil ↗</Link>
        </div>
      </section>

      <h3 className="sm-h3">Mes projets ({view.projects.length})</h3>
      {view.projects.length === 0 && <div className="sm-empty">Aucun projet pour le moment. Créez-en un depuis « Projets » : il apparaîtra ici.</div>}

      <div className="sm-list">
        {view.projects.map((p, i) => {
          const st = projectStatusStyle(p.status);
          const isOpen = open === p.id;
          return (
            <article key={p.id} className="sm-proj" style={{ animationDelay: `${Math.min(i, 10) * 0.04}s` }}>
              <div className="sm-proj-top">
                <div className="sm-proj-main">
                  <div className="sm-proj-name">{p.title}</div>
                  <div className="sm-pills">
                    <span className="sm-pill" style={{ color: st.color, background: st.bg, borderColor: st.border }}>{p.statusLabel}</span>
                    <span className={`sm-pill ${p.shown ? 'vis' : 'hid'}`}>{p.shown ? '👁 Visible sur l\'accueil' : 'Masqué'}</span>
                    {!p.coverImageUrl && <span className="sm-pill hid" title="Ajoutez une photo de couverture au projet pour l&apos;illustrer sur l&apos;accueil">📷 Sans photo</span>}
                    {!p.isPublicToMembers && <span className="sm-pill hid" title="Le projet n'est pas partagé avec les membres">🔒 Non public</span>}
                  </div>
                </div>
              </div>
              <div className="sm-proj-actions">
                {draft.mode === 'MANUAL' && (
                  <button type="button" className={`sm-small ${p.selected ? 'on' : ''}`} disabled={busy === p.id} onClick={() => toggle(p.id, !p.selected)}>
                    {p.selected ? '✓ Sélectionné' : '+ Ajouter à la vitrine'}
                  </button>
                )}
                <button type="button" className="sm-small" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.id)}>
                  {isOpen ? 'Fermer' : 'Changer le statut'}
                </button>
              </div>
              {isOpen && (
                <div className="sm-status">
                  <ProjectStatusActions projectId={p.id} status={p.status as ProjectStatus} role="SUPER_ADMIN"
                    onDone={() => { setOpen(null); flash('Statut mis à jour.'); reload(); }} />
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}

const CSS = `
  .sm-wrap { max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 1rem; }
  .sm-hero { display: flex; gap: 1rem; align-items: center; justify-content: space-between; background: linear-gradient(135deg, #1E3A8A, #2563EB); color: #fff; border-radius: 22px; padding: 1.3rem 1.4rem; box-shadow: 0 14px 34px rgba(37,99,235,.28); }
  .sm-h { margin: 0 0 .3rem; font-size: 1.2rem; font-weight: 800; }
  .sm-sub { margin: 0; font-size: .82rem; line-height: 1.5; opacity: .9; }
  .sm-count { min-width: 74px; text-align: center; background: rgba(255,255,255,.16); border-radius: 16px; padding: .6rem .5rem; }
  .sm-count b { display: block; font-size: 1.7rem; line-height: 1; }
  .sm-count span { font-size: .68rem; font-weight: 700; opacity: .9; }
  .sm-card, .sm-proj { background: var(--bg-ffffff, #fff); border: 1px solid var(--bd-eef1f5, #EEF1F5); border-radius: 20px; box-shadow: 0 8px 26px rgba(15,23,42,.06); }
  .sm-card { padding: 1.2rem; display: flex; flex-direction: column; gap: 1.1rem; }
  .sm-row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
  .sm-t { font-size: .88rem; font-weight: 800; color: var(--fg-0f172a, #0F172A); display: block; }
  .sm-d { font-size: .76rem; color: var(--fg-64748b, #64748B); margin-top: .25rem; line-height: 1.45; }
  .sm-switch { flex: none; width: 52px; height: 30px; border-radius: 99px; border: none; cursor: pointer; background: var(--bg-cbd5e1, #CBD5E1); position: relative; transition: background .25s; padding: 0; }
  .sm-switch i { position: absolute; top: 3px; left: 3px; width: 24px; height: 24px; border-radius: 50%; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.25); transition: transform .25s cubic-bezier(.22,1,.36,1); }
  .sm-switch.on { background: #10B981; }
  .sm-switch.on i { transform: translateX(22px); }
  .sm-modes { display: grid; grid-template-columns: 1fr; gap: .7rem; }
  @media (min-width: 560px) { .sm-modes { grid-template-columns: 1fr 1fr; } }
  .sm-mode { text-align: left; cursor: pointer; border: 2px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-f8fafc, #F8FAFC); border-radius: 16px; padding: .85rem 1rem; display: flex; flex-direction: column; gap: .2rem; transition: all .2s; font-family: inherit; }
  .sm-mode b { font-size: .86rem; color: var(--fg-0f172a, #0F172A); }
  .sm-mode span { font-size: .74rem; color: var(--fg-64748b, #64748B); }
  .sm-mode.on { border-color: #2563EB; background: var(--bg-eff6ff, #EFF6FF); box-shadow: 0 6px 18px rgba(37,99,235,.15); }
  .sm-block { display: flex; flex-direction: column; gap: .6rem; }
  .sm-chips { display: flex; flex-wrap: wrap; gap: .45rem; }
  .sm-chip { cursor: pointer; font-family: inherit; font-size: .74rem; font-weight: 800; padding: .4rem .8rem; border-radius: 99px; border: 1px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-ffffff, #fff); color: var(--fg-64748b, #64748B); transition: all .18s; }
  .sm-chip:active { transform: scale(.95); }
  .sm-range { width: 100%; accent-color: #2563EB; }
  .sm-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .8rem; }
  .sm-btn { cursor: pointer; font-family: inherit; font-weight: 800; font-size: .84rem; color: #fff; background: linear-gradient(135deg, #2563EB, #1D4ED8); border: none; border-radius: 14px; padding: .75rem 1.3rem; box-shadow: 0 8px 20px rgba(37,99,235,.3); transition: transform .15s, opacity .2s; }
  .sm-btn:disabled { opacity: .45; cursor: not-allowed; box-shadow: none; }
  .sm-btn:not(:disabled):active { transform: scale(.97); }
  .sm-link { font-size: .8rem; font-weight: 800; color: #2563EB; text-decoration: none; }
  .sm-h3 { margin: .4rem 0 0; font-size: 1rem; font-weight: 800; color: var(--fg-0f172a, #0F172A); }
  .sm-list { display: flex; flex-direction: column; gap: .8rem; }
  .sm-proj { padding: 1rem 1.1rem; display: flex; flex-direction: column; gap: .8rem; animation: smIn .45s cubic-bezier(.22,1,.36,1) both; }
  @keyframes smIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  .sm-proj-name { font-size: .94rem; font-weight: 800; color: var(--fg-0f172a, #0F172A); line-height: 1.35; word-break: break-word; }
  .sm-pills { display: flex; flex-wrap: wrap; gap: .4rem; margin-top: .45rem; }
  .sm-pill { font-size: .66rem; font-weight: 800; padding: .22rem .6rem; border-radius: 99px; border: 1px solid var(--bd-e2e8f0, #E2E8F0); }
  .sm-pill.vis { color: var(--fg-059669, #059669); background: var(--bg-ecfdf5, #ECFDF5); border-color: var(--bd-a7f3d0, #A7F3D0); }
  .sm-pill.hid { color: var(--fg-64748b, #64748B); background: var(--bg-f1f5f9, #F1F5F9); }
  .sm-proj-actions { display: flex; flex-wrap: wrap; gap: .5rem; }
  .sm-small { cursor: pointer; font-family: inherit; font-size: .76rem; font-weight: 800; padding: .5rem .9rem; border-radius: 12px; border: 1px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-ffffff, #fff); color: var(--fg-334155, #334155); box-shadow: 0 3px 10px rgba(15,23,42,.05); transition: all .18s; }
  .sm-small.on { background: #2563EB; border-color: #2563EB; color: #fff; }
  .sm-small:disabled { opacity: .5; }
  .sm-status { border-top: 1px dashed var(--bd-e2e8f0, #E2E8F0); padding-top: .8rem; }
  .sm-err, .sm-ok, .sm-empty { border-radius: 14px; padding: .8rem 1rem; font-size: .82rem; font-weight: 700; }
  .sm-err { background: var(--bg-fef2f2, #FEF2F2); color: var(--fg-dc2626, #DC2626); border: 1px solid var(--bd-fecaca, #FECACA); }
  .sm-ok { background: var(--bg-ecfdf5, #ECFDF5); color: var(--fg-059669, #059669); border: 1px solid var(--bd-a7f3d0, #A7F3D0); }
  .sm-empty { background: var(--bg-f8fafc, #F8FAFC); color: var(--fg-64748b, #64748B); text-align: center; }
  .sm-skel { height: 260px; border-radius: 22px; background: var(--bg-f1f5f9, #F1F5F9); animation: smPulse 1.2s ease-in-out infinite; }
  @keyframes smPulse { 50% { opacity: .5; } }
  @media (prefers-reduced-motion: reduce) { .sm-proj, .sm-skel { animation: none; } }
`;
