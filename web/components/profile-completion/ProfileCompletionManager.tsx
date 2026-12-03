// web/components/profile-completion/ProfileCompletionManager.tsx
//
// v1.0 — 🆕 NOUVEAU : « Profils à compléter » du super admin.
//   1) STATISTIQUES : part des membres au profil complet, champs les plus souvent manquants, détail par antenne.
//   2) RÉGLAGES de l'association (AssociationSetting `members.profileCompletion`) : alerte du tableau de bord, rappel
//      e-mail, fréquence (tous les N jours), délai avant le 1er rappel, plafond d'envois par jour, et CHOIX des champs
//      indispensables parmi le catalogue.
//   3) E-MAIL : aperçu tel que le reçoit un membre + bouton « M'envoyer un test » (vérifie le SMTP, aucune trace).
//   Cartes ombrées uniquement (jamais de <table>), styles `pcm-`, thème sombre via variables CSS, mobile d'abord.
//
'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  profileCompletionApi,
  type ProfileCompletionAdminView,
  type ProfileCompletionSettings,
} from '../../lib/profile-completion-api';

const same = (a: ProfileCompletionSettings, b: ProfileCompletionSettings) => JSON.stringify(a) === JSON.stringify(b);

function Stepper({ value, min, max, unit, onChange, label }: { value: number; min: number; max: number; unit: string; onChange: (n: number) => void; label: string }) {
  return (
    <div className="pcm-step" role="group" aria-label={label}>
      <button type="button" aria-label="Diminuer" disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>−</button>
      <span><b>{value}</b> {unit}{value > 1 && unit === 'jour' ? 's' : ''}</span>
      <button type="button" aria-label="Augmenter" disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>+</button>
    </div>
  );
}

function Switch({ on, onChange, title, sub }: { on: boolean; onChange: (v: boolean) => void; title: string; sub: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={`pcm-sw ${on ? 'on' : ''}`} onClick={() => onChange(!on)}>
      <span className="pcm-sw-txt"><b>{title}</b><small>{sub}</small></span>
      <span className="pcm-sw-knob" aria-hidden="true"><i /></span>
    </button>
  );
}

export function ProfileCompletionManager() {
  const [view, setView] = useState<ProfileCompletionAdminView | null>(null);
  const [draft, setDraft] = useState<ProfileCompletionSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = useCallback(() => {
    return profileCompletionApi
      .adminLoad()
      .then((v) => { setView(v); setDraft(v.settings); setError(null); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Chargement impossible.'));
  }, []);

  useEffect(() => {
    let off = false;
    void profileCompletionApi
      .adminLoad()
      .then((v) => { if (!off) { setView(v); setDraft(v.settings); } })
      .catch((e: unknown) => { if (!off) setError(e instanceof Error ? e.message : 'Chargement impossible.'); });
    return () => { off = true; };
  }, []);

  if (error && !view) {
    return <div className="pcm-wrap"><div className="pcm-card pcm-err" role="alert">{error}<button type="button" className="pcm-btn ghost" onClick={() => void load()}>Réessayer</button></div><Styles /></div>;
  }
  if (!view || !draft) {
    return <div className="pcm-wrap"><div className="pcm-card pcm-skel" aria-busy="true">Chargement…</div><Styles /></div>;
  }

  const { stats, catalog } = view;
  const complete = stats.members - stats.incomplete;
  const pct = stats.members ? Math.round((complete / stats.members) * 100) : 100;
  const dirty = !same(draft, view.settings);
  const fieldRows = catalog
    .map((c) => ({ ...c, n: stats.byField[c.code] ?? 0, required: draft.requiredFields.includes(c.code) }))
    .sort((a, b) => Number(b.required) - Number(a.required) || b.n - a.n);
  const set = <K extends keyof ProfileCompletionSettings>(k: K, v: ProfileCompletionSettings[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const toggleField = (code: string) =>
    setDraft((d) => {
      if (!d) return d;
      const has = d.requiredFields.includes(code);
      if (has && d.requiredFields.length === 1) return d; // au moins un champ indispensable
      return { ...d, requiredFields: has ? d.requiredFields.filter((c) => c !== code) : [...d.requiredFields, code] };
    });

  const save = () => {
    setSaving(true); setNotice(null); setError(null);
    void profileCompletionApi
      .adminSave(draft)
      .then((v) => { setView(v); setDraft(v.settings); setPreview(null); setNotice('Réglages enregistrés.'); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Enregistrement impossible.'))
      .finally(() => setSaving(false));
  };

  const showPreview = () => {
    setPreviewBusy(true); setError(null);
    void profileCompletionApi
      .adminPreview()
      .then((p) => setPreview({ subject: p.subject, html: p.html }))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Aperçu impossible.'))
      .finally(() => setPreviewBusy(false));
  };

  const sendTest = () => {
    setTesting(true); setNotice(null); setError(null);
    void profileCompletionApi
      .adminTest()
      .then((r) => { if (r.sent) setNotice(`E-mail de test envoyé à ${r.to}.`); else setError(r.reason ?? 'Envoi impossible.'); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Envoi impossible.'))
      .finally(() => setTesting(false));
  };

  return (
    <div className="pcm-wrap">
      <Styles />

      {error && <div className="pcm-card pcm-err" role="alert">{error}</div>}
      {notice && <div className="pcm-card pcm-ok" role="status">{notice}</div>}

      {/* ── Vue d'ensemble ── */}
      <section className="pcm-card pcm-hero">
        <div className="pcm-ring" aria-hidden="true">
          <svg width="92" height="92" viewBox="0 0 92 92">
            <circle cx="46" cy="46" r="38" fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="9" />
            <circle cx="46" cy="46" r="38" fill="none" stroke="#FCD116" strokeWidth="9" strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 38} strokeDashoffset={2 * Math.PI * 38 * (1 - pct / 100)} />
          </svg>
          <span>{pct}%</span>
        </div>
        <div>
          <h2>Profils des membres</h2>
          <p><b>{complete}</b> complet{complete > 1 ? 's' : ''} sur <b>{stats.members}</b> membre{stats.members > 1 ? 's' : ''} actif{stats.members > 1 ? 's' : ''}.</p>
          <p className="pcm-hero-sub">{stats.incomplete === 0 ? 'Tous les profils sont complets 🎉' : `${stats.incomplete} profil${stats.incomplete > 1 ? 's' : ''} à compléter.`}</p>
        </div>
      </section>

      {/* ── Réglages ── */}
      <section className="pcm-card">
        <h3 className="pcm-h">Réglages</h3>
        <div className="pcm-sws">
          <Switch on={draft.enabled} onChange={(v) => set('enabled', v)} title="Invitation à compléter le profil" sub="Interrupteur général (alerte + e-mail)." />
          <Switch on={draft.banner} onChange={(v) => set('banner', v)} title="Alerte sur le tableau de bord" sub="Affichée à chaque connexion tant que le profil est incomplet." />
          <Switch on={draft.email} onChange={(v) => set('email', v)} title="Rappel par e-mail" sub="Un e-mail tous les N jours tant que le profil est incomplet." />
        </div>
        <div className="pcm-grid">
          <div className="pcm-field"><label>Fréquence des rappels</label><Stepper label="Fréquence" value={draft.intervalDays} min={1} max={60} unit="jour" onChange={(n) => set('intervalDays', n)} /></div>
          <div className="pcm-field"><label>1er rappel après</label><Stepper label="Délai" value={draft.startAfterDays} min={0} max={30} unit="jour" onChange={(n) => set('startAfterDays', n)} /></div>
          <div className="pcm-field">
            <label htmlFor="pcm-max">E-mails max. par jour</label>
            <input id="pcm-max" className="pcm-input" type="number" inputMode="numeric" min={1} max={5000} value={draft.maxPerRun}
              onChange={(e) => set('maxPerRun', Math.min(5000, Math.max(1, Math.trunc(Number(e.target.value) || 1))))} />
          </div>
        </div>
        {!view.smtpConfigured && <p className="pcm-warn">⚠️ Aucun serveur d&apos;e-mail (SMTP) n&apos;est configuré : les rappels ne partiront pas.</p>}
      </section>

      {/* ── Champs indispensables ── */}
      <section className="pcm-card">
        <h3 className="pcm-h">Informations indispensables</h3>
        <p className="pcm-sub">Touchez un champ pour l&apos;exiger ou non. Le nombre indique combien de membres ne l&apos;ont pas renseigné.</p>
        <div className="pcm-fields">
          {fieldRows.map((f) => (
            <button key={f.code} type="button" aria-pressed={f.required} className={`pcm-chip ${f.required ? 'on' : ''}`} onClick={() => toggleField(f.code)}>
              <span className="pcm-chk" aria-hidden="true">{f.required ? '✓' : ''}</span>
              <span className="pcm-chip-l">{f.label}</span>
              <span className={`pcm-n ${f.n === 0 ? 'zero' : ''}`}>{f.n}</span>
            </button>
          ))}
        </div>
        <div className="pcm-save">
          <button type="button" className="pcm-btn" disabled={!dirty || saving} onClick={save}>{saving ? 'Enregistrement…' : 'Enregistrer les réglages'}</button>
          {dirty && <button type="button" className="pcm-btn ghost" onClick={() => setDraft(view.settings)}>Annuler</button>}
        </div>
      </section>

      {/* ── Par antenne ── */}
      {stats.byAntenna.length > 0 && (
        <section className="pcm-card">
          <h3 className="pcm-h">Par antenne</h3>
          <div className="pcm-ants">
            {stats.byAntenna.map((a, i) => {
              const p = a.members ? Math.round(((a.members - a.incomplete) / a.members) * 100) : 100;
              return (
                <div key={a.id || 'none'} className="pcm-ant" style={{ animationDelay: `${Math.min(i, 10) * 0.04}s` }}>
                  <div className="pcm-ant-top"><b>{a.name}</b><span>{a.incomplete} à compléter / {a.members}</span></div>
                  <div className="pcm-bar"><i style={{ width: `${p}%` }} /></div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ── E-mail ── */}
      <section className="pcm-card">
        <h3 className="pcm-h">E-mail de rappel</h3>
        <p className="pcm-sub">Vérifiez le rendu, ou recevez-le sur votre propre adresse pour tester le serveur d&apos;e-mail.</p>
        <div className="pcm-save">
          <button type="button" className="pcm-btn ghost" disabled={previewBusy} onClick={showPreview}>{previewBusy ? 'Chargement…' : 'Voir l’aperçu'}</button>
          <button type="button" className="pcm-btn" disabled={testing || !view.smtpConfigured} onClick={sendTest}>{testing ? 'Envoi…' : 'M’envoyer un test'}</button>
        </div>
        {preview && (
          <div className="pcm-prev">
            <div className="pcm-prev-subj">Objet : <b>{preview.subject}</b></div>
            <iframe title="Aperçu de l’e-mail" sandbox="" srcDoc={preview.html} className="pcm-frame" />
          </div>
        )}
      </section>
    </div>
  );
}

function Styles() {
  return (
    <style>{`
      .pcm-wrap { max-width: 760px; margin: 0 auto; padding: 1rem 1rem 3rem; display: flex; flex-direction: column; gap: 1rem; font-family: 'DM Sans', sans-serif; }
      .pcm-card { background: var(--bg-ffffff, #fff); border: 1px solid var(--bd-e2e8f0, #E2E8F0); border-radius: 22px; padding: 1.2rem; box-shadow: 0 6px 22px rgba(15,23,42,.06); animation: pcmIn .45s cubic-bezier(.22,1,.36,1) both; color: var(--fg-0f172a, #0F172A); }
      @keyframes pcmIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
      .pcm-hero { display: flex; align-items: center; gap: 1.1rem; color: #fff; border: none; background: linear-gradient(135deg, #0F3D2E 0%, #1B5E42 55%, #C89F3D 135%); box-shadow: 0 16px 38px rgba(15,61,46,.3); }
      .pcm-hero h2 { margin: 0 0 .25rem; font-family: 'Cormorant Garamond', serif; font-size: 1.6rem; }
      .pcm-hero p { margin: 0; font-size: .92rem; } .pcm-hero-sub { opacity: .85; margin-top: .2rem !important; font-size: .82rem !important; }
      .pcm-ring { position: relative; flex: none; width: 92px; height: 92px; } .pcm-ring svg { transform: rotate(-90deg); display: block; }
      .pcm-ring span { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 1.1rem; }
      .pcm-h { margin: 0 0 .8rem; font-size: .72rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: var(--fg-1d4ed8, #1D4ED8); }
      .pcm-sub { margin: -.3rem 0 .9rem; font-size: .8rem; line-height: 1.5; color: var(--fg-475569, #475569); }
      .pcm-sws { display: flex; flex-direction: column; gap: .55rem; margin-bottom: 1rem; }
      .pcm-sw { display: flex; align-items: center; justify-content: space-between; gap: .8rem; width: 100%; min-height: 56px; padding: .65rem .9rem; text-align: left; font: inherit; color: inherit; cursor: pointer; border-radius: 16px; border: 1.5px solid var(--bd-e2e8f0, #E2E8F0); background: rgba(148,163,184,.08); transition: border-color .2s, background .2s; }
      .pcm-sw.on { border-color: #2D6A4F; background: rgba(45,106,79,.10); }
      .pcm-sw-txt { display: flex; flex-direction: column; gap: .1rem; min-width: 0; } .pcm-sw-txt b { font-size: .88rem; } .pcm-sw-txt small { font-size: .74rem; color: var(--fg-64748b, #64748B); line-height: 1.35; }
      .pcm-sw-knob { flex: none; width: 46px; height: 26px; border-radius: 99px; background: #CBD5E1; position: relative; transition: background .2s; } .pcm-sw.on .pcm-sw-knob { background: #2D6A4F; }
      .pcm-sw-knob i { position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.25); transition: transform .2s; } .pcm-sw.on .pcm-sw-knob i { transform: translateX(20px); }
      .pcm-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .8rem; }
      .pcm-field { display: flex; flex-direction: column; gap: .35rem; min-width: 0; } .pcm-field label { font-size: .66rem; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--fg-94a3b8, #94A3B8); }
      .pcm-step { display: flex; align-items: center; justify-content: space-between; gap: .4rem; height: 46px; padding: 0 .3rem; border-radius: 14px; border: 1.5px solid var(--bd-e2e8f0, #E2E8F0); }
      .pcm-step button { width: 36px; height: 36px; border-radius: 11px; border: none; cursor: pointer; font-size: 1.1rem; font-weight: 800; background: rgba(45,106,79,.14); color: #2D6A4F; } .pcm-step button:disabled { opacity: .35; cursor: not-allowed; } .pcm-step span { font-size: .84rem; white-space: nowrap; }
      .pcm-input { height: 46px; border-radius: 14px; border: 1.5px solid var(--bd-e2e8f0, #E2E8F0); padding: 0 .85rem; font: inherit; font-size: .9rem; background: transparent; color: inherit; width: 100%; outline: none; } .pcm-input:focus { border-color: #2D6A4F; box-shadow: 0 0 0 3px rgba(45,106,79,.12); }
      .pcm-warn { margin: .9rem 0 0; padding: .65rem .8rem; border-radius: 12px; background: rgba(245,158,11,.14); color: #B45309; font-size: .8rem; font-weight: 600; }
      .pcm-fields { display: flex; flex-wrap: wrap; gap: .5rem; }
      .pcm-chip { display: inline-flex; align-items: center; gap: .5rem; min-height: 44px; padding: .4rem .7rem .4rem .5rem; border-radius: 99px; cursor: pointer; font: inherit; font-size: .82rem; font-weight: 700; color: inherit; border: 1.5px solid var(--bd-e2e8f0, #E2E8F0); background: transparent; transition: transform .15s, border-color .2s, background .2s; } .pcm-chip:active { transform: scale(.96); }
      .pcm-chip.on { border-color: #2D6A4F; background: rgba(45,106,79,.12); }
      .pcm-chk { width: 22px; height: 22px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: .75rem; color: #fff; border: 1.5px solid #CBD5E1; } .pcm-chip.on .pcm-chk { background: #2D6A4F; border-color: #2D6A4F; }
      .pcm-n { min-width: 26px; padding: .1rem .45rem; border-radius: 99px; text-align: center; font-size: .72rem; font-weight: 800; background: rgba(245,158,11,.2); color: #D97706; } .pcm-n.zero { background: rgba(16,185,129,.18); color: #059669; }
      .pcm-save { display: flex; flex-wrap: wrap; gap: .6rem; margin-top: 1rem; }
      .pcm-btn { min-height: 46px; padding: 0 1.2rem; border: none; border-radius: 14px; cursor: pointer; font: inherit; font-size: .85rem; font-weight: 800; color: #fff; background: linear-gradient(135deg, #1A4731, #2D6A4F); box-shadow: 0 4px 14px rgba(26,71,49,.28); } .pcm-btn:disabled { opacity: .5; cursor: not-allowed; box-shadow: none; }
      .pcm-btn.ghost { background: rgba(148,163,184,.16); color: inherit; box-shadow: none; }
      .pcm-ants { display: flex; flex-direction: column; gap: .8rem; } .pcm-ant { animation: pcmIn .4s both; } .pcm-ant-top { display: flex; justify-content: space-between; gap: .6rem; font-size: .84rem; margin-bottom: .35rem; } .pcm-ant-top span { color: var(--fg-64748b, #64748B); font-size: .76rem; text-align: right; }
      .pcm-bar { height: 8px; border-radius: 99px; background: rgba(148,163,184,.25); overflow: hidden; } .pcm-bar i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, #10B981, #34D399); transition: width .5s; }
      .pcm-prev { margin-top: 1rem; } .pcm-prev-subj { font-size: .8rem; margin-bottom: .5rem; } .pcm-frame { width: 100%; height: 560px; border: 1px solid var(--bd-e2e8f0, #E2E8F0); border-radius: 14px; background: #fff; }
      .pcm-err { border-color: rgba(220,38,38,.4); color: #B91C1C; font-weight: 600; font-size: .85rem; display: flex; flex-wrap: wrap; gap: .6rem; align-items: center; justify-content: space-between; }
      .pcm-ok { border-color: rgba(16,185,129,.45); color: #059669; font-weight: 700; font-size: .85rem; }
      .pcm-skel { text-align: center; color: var(--fg-64748b, #64748B); padding: 2.5rem 1rem; }
      @media (max-width: 560px) { .pcm-grid { grid-template-columns: minmax(0, 1fr); } .pcm-hero { flex-direction: column; text-align: center; } .pcm-frame { height: 460px; } }
      @media (prefers-reduced-motion: reduce) { .pcm-card, .pcm-ant { animation: none; } }
    `}</style>
  );
}
