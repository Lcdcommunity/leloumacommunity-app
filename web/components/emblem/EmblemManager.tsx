// web/components/emblem/EmblemManager.tsx
//
// v1.0 — 🆕 NOUVEAU : écran super admin « Emblème & drapeau » : drapeau d'un pays, couleurs de l'association, image
//   envoyée ou aucun emblème, avec aperçu en direct (carte de membre, profil, menu mobile).
//   Cartes ombrées animées uniquement (jamais de <table>), styles `emb-`, thème sombre via variables CSS, mobile d'abord.
//
'use client';

import { useEffect, useState, type ChangeEvent } from 'react';
import { api } from '../../lib/api-client';
import {
  emblemAdminApi,
  type CatalogFlag,
  type Emblem,
  type EmblemConfig,
  type EmblemMode,
  type EmblemSettings,
  type StripeDirection,
} from '../../lib/emblem-api';
import { EmblemFlag, emblemGradient } from './EmblemFlag';

const MODES: Array<{ mode: EmblemMode; icon: string; title: string; hint: string }> = [
  { mode: 'FLAG', icon: '🏳️', title: "Drapeau d'un pays", hint: 'Choisissez dans la liste' },
  { mode: 'COLORS', icon: '🎨', title: 'Mes couleurs', hint: 'Jusqu\'à 5 bandes' },
  { mode: 'IMAGE', icon: '🖼️', title: 'Mon image', hint: 'Blason ou drapeau' },
  { mode: 'NONE', icon: '🚫', title: 'Aucun', hint: 'Sans emblème' },
];

const MAX_COLORS = 5;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

interface Draft {
  mode: EmblemMode;
  countryCode: string;
  colors: { id: number; value: string }[];
  direction: StripeDirection;
  imageFileId: string;
  imageUrl: string;
}

let colorId = 0;
const color = (value: string) => ({ id: ++colorId, value });

const search = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

function toDraft({ config, emblem }: EmblemSettings): Draft {
  return {
    mode: config.mode,
    countryCode: config.countryCode ?? '',
    colors: (config.colors ?? ['#1B5E42', '#C89F3D']).map(color),
    direction: config.direction ?? 'VERTICAL',
    imageFileId: config.imageFileId ?? '',
    imageUrl: emblem.imageUrl ?? '',
  };
}

/** Réglage à enregistrer, ou null tant que le choix est incomplet. */
function toConfig(draft: Draft): EmblemConfig | null {
  switch (draft.mode) {
    case 'FLAG':
      return draft.countryCode ? { mode: 'FLAG', countryCode: draft.countryCode } : null;
    case 'COLORS':
      return draft.colors.length
        ? { mode: 'COLORS', colors: draft.colors.map((c) => c.value.toUpperCase()), direction: draft.direction }
        : null;
    case 'IMAGE':
      return draft.imageFileId ? { mode: 'IMAGE', imageFileId: draft.imageFileId } : null;
    default:
      return { mode: 'NONE' };
  }
}

const fingerprint = (config: EmblemConfig | null) =>
  config
    ? [config.mode, config.countryCode ?? '', (config.colors ?? []).join(','), config.direction ?? '', config.imageFileId ?? ''].join('|')
    : '';

function toPreview(draft: Draft, catalog: CatalogFlag[]): Emblem {
  const empty: Emblem = { mode: 'NONE', label: null, countryCode: null, emoji: null, design: null, imageUrl: null };
  if (draft.mode === 'FLAG') {
    const flag = catalog.find((f) => f.code === draft.countryCode);
    return flag
      ? { ...empty, mode: 'FLAG', label: flag.name, countryCode: flag.code, emoji: flag.emoji, design: flag.design }
      : empty;
  }
  if (draft.mode === 'COLORS' && draft.colors.length) {
    return {
      ...empty,
      mode: 'COLORS',
      design: { direction: draft.direction, stripes: draft.colors.map((c) => ({ color: c.value, weight: 1 })) },
    };
  }
  if (draft.mode === 'IMAGE' && draft.imageUrl) return { ...empty, mode: 'IMAGE', imageUrl: draft.imageUrl };
  return empty;
}

const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export function EmblemManager() {
  const [settings, setSettings] = useState<EmblemSettings | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [organization, setOrganization] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    let off = false;
    emblemAdminApi
      .settings()
      .then((value) => { if (!off) { setSettings(value); setDraft(toDraft(value)); } })
      .catch((e: unknown) => { if (!off) setError(message(e, 'Chargement impossible.')); });
    api
      .getAssociation()
      .then((association: { name: string }) => { if (!off) setOrganization(association.name); })
      // L'aperçu reste lisible sans le nom.
      .catch(() => undefined);
    return () => { off = true; };
  }, []);

  if (!settings || !draft) {
    return (
      <div className="emb-wrap">
        <style>{CSS}</style>
        {error ? <div className="emb-err" role="alert">{error}</div> : <div className="emb-skel" aria-hidden="true" />}
      </div>
    );
  }

  const config = toConfig(draft);
  const dirty = fingerprint(config) !== fingerprint(settings.config);
  const preview = toPreview(draft, settings.catalog);
  const stripe = emblemGradient(preview, 'bottom');
  const flags = settings.catalog.filter((f) => search(f.name).includes(search(query)));
  const name = organization || 'Votre association';

  const change = (patch: Partial<Draft>) => {
    setDraft({ ...draft, ...patch });
    setNotice(null);
    setError(null);
  };

  const moveColor = (index: number) => {
    const next = [...draft.colors];
    [next[index - 1], next[index]] = [next[index], next[index - 1]];
    change({ colors: next });
  };

  const upload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) { setError('Formats acceptés : PNG, JPG ou WebP.'); return; }
    if (file.size > MAX_IMAGE_BYTES) { setError('Image trop lourde (5 Mo maximum).'); return; }
    setUploading(true);
    setError(null);
    api
      .uploadFile(file, { category: 'OTHER', folder: 'emblem', description: 'Emblème de l’association' })
      .then((saved) => {
        setDraft((current) => (current ? { ...current, imageFileId: saved.id, imageUrl: saved.url } : current));
      })
      .catch((e: unknown) => setError(message(e, 'Envoi impossible.')))
      .finally(() => setUploading(false));
  };

  const save = () => {
    if (!config) return;
    setSaving(true);
    setError(null);
    emblemAdminApi
      .save(config)
      .then((value) => {
        setSettings(value);
        setDraft(toDraft(value));
        setNotice('Emblème enregistré. Vos membres le verront dans quelques minutes au plus.');
      })
      .catch((e: unknown) => setError(message(e, 'Enregistrement impossible.')))
      .finally(() => setSaving(false));
  };

  return (
    <div className="emb-wrap">
      <style>{CSS}</style>

      <header className="emb-head">
        <h2>Emblème &amp; drapeau</h2>
        <p>Il apparaît sur les cartes de membre (écran et PDF), les profils et le bouton central du menu mobile.</p>
      </header>

      {/* Aperçu en direct */}
      <section className="emb-card" aria-label="Aperçu">
        <h3>Aperçu</h3>
        <div className="emb-previews" key={fingerprint(config)}>
          <figure>
            <div className="emb-mini-card">
              <span className="emb-mini-logo">{name.charAt(0).toUpperCase()}</span>
              <span className="emb-mini-name">{name}</span>
              <EmblemFlag emblem={preview} className="emb-mini-flag" />
            </div>
            <figcaption>Carte de membre</figcaption>
          </figure>
          <figure>
            <div className="emb-mini-profile">
              <span className="emb-mini-avatar" />
              <span className="emb-mini-lines"><i /><i /></span>
              {stripe && <span className="emb-mini-stripe" style={{ background: stripe }} />}
              {preview.mode === 'IMAGE' && <EmblemFlag emblem={preview} className="emb-mini-badge" />}
            </div>
            <figcaption>Profil membre</figcaption>
          </figure>
          <figure>
            <div className="emb-mini-menu">
              <span className="emb-mini-fab">
                {preview.mode === 'FLAG' ? preview.emoji
                  : preview.mode === 'NONE' ? <span className="emb-burger"><i /><i /><i /></span>
                  : <EmblemFlag emblem={preview} className="emb-mini-disc" />}
              </span>
            </div>
            <figcaption>Menu mobile</figcaption>
          </figure>
        </div>
      </section>

      {/* Choix du type */}
      <div className="emb-modes" role="radiogroup" aria-label="Type d'emblème">
        {MODES.map((m) => (
          <button
            key={m.mode}
            type="button"
            role="radio"
            aria-checked={draft.mode === m.mode}
            className={`emb-mode${draft.mode === m.mode ? ' on' : ''}`}
            onClick={() => change({ mode: m.mode })}
          >
            <span className="emb-mode-ico" aria-hidden="true">{m.icon}</span>
            <strong>{m.title}</strong>
            <small>{m.hint}</small>
          </button>
        ))}
      </div>

      {draft.mode === 'FLAG' && (
        <section className="emb-card">
          <input
            className="emb-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un pays"
            aria-label="Rechercher un pays"
          />
          <div className="emb-flags">
            {flags.map((f) => (
              <button
                key={f.code}
                type="button"
                className={`emb-flag${draft.countryCode === f.code ? ' on' : ''}`}
                aria-pressed={draft.countryCode === f.code}
                onClick={() => change({ countryCode: f.code })}
              >
                <EmblemFlag
                  emblem={{ mode: 'FLAG', label: f.name, countryCode: f.code, emoji: f.emoji, design: f.design, imageUrl: null }}
                  className="emb-flag-art"
                />
                <span>{f.name}</span>
              </button>
            ))}
          </div>
          <p className="emb-help">Votre drapeau n’est pas dans la liste ? Choisissez « Mon image » et envoyez-le.</p>
        </section>
      )}

      {draft.mode === 'COLORS' && (
        <section className="emb-card">
          <div className="emb-direction" role="radiogroup" aria-label="Sens des bandes">
            {([['VERTICAL', 'Bandes verticales'], ['HORIZONTAL', 'Bandes horizontales']] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={draft.direction === value}
                className={draft.direction === value ? 'on' : ''}
                onClick={() => change({ direction: value })}
              >
                {label}
              </button>
            ))}
          </div>
          <ul className="emb-colors">
            {draft.colors.map((c, index) => (
              <li key={c.id}>
                <input
                  type="color"
                  value={c.value.toLowerCase()}
                  aria-label={`Couleur ${index + 1}`}
                  onChange={(e) => change({
                    colors: draft.colors.map((item) => (item.id === c.id ? { ...item, value: e.target.value } : item)),
                  })}
                />
                <code>{c.value.toUpperCase()}</code>
                <button type="button" onClick={() => moveColor(index)} disabled={index === 0} aria-label="Monter la couleur">↑</button>
                <button
                  type="button"
                  className="danger"
                  disabled={draft.colors.length === 1}
                  aria-label="Retirer la couleur"
                  onClick={() => change({ colors: draft.colors.filter((item) => item.id !== c.id) })}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="emb-add"
            disabled={draft.colors.length >= MAX_COLORS}
            onClick={() => change({ colors: [...draft.colors, color('#FFFFFF')] })}
          >
            + Ajouter une couleur
          </button>
        </section>
      )}

      {draft.mode === 'IMAGE' && (
        <section className="emb-card">
          <label className={`emb-drop${uploading ? ' busy' : ''}`}>
            <input type="file" accept={IMAGE_TYPES.join(',')} onChange={upload} disabled={uploading} />
            {draft.imageUrl && <EmblemFlag emblem={preview} className="emb-drop-img" />}
            <strong>{uploading ? 'Envoi en cours…' : draft.imageUrl ? 'Changer l’image' : 'Choisir une image'}</strong>
            <small>PNG, JPG ou WebP, 5 Mo maximum. Une image au format paysage rend mieux.</small>
          </label>
        </section>
      )}

      {draft.mode === 'NONE' && (
        <section className="emb-card">
          <p className="emb-help">Aucun drapeau ne sera affiché. Le bouton central du menu mobile montrera une icône de menu.</p>
        </section>
      )}

      {error && <div className="emb-err" role="alert">{error}</div>}
      {notice && <div className="emb-ok" role="status">{notice}</div>}

      <div className="emb-actions">
        <button type="button" className="emb-cancel" disabled={!dirty || saving} onClick={() => { setDraft(toDraft(settings)); setError(null); }}>
          Annuler
        </button>
        <button type="button" className="emb-save" disabled={!dirty || !config || saving || uploading} onClick={save}>
          {saving ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>
    </div>
  );
}

const CSS = `
@keyframes emb-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
@keyframes emb-pop { from { transform: scale(.94); opacity: .4; } to { transform: scale(1); opacity: 1; } }
@keyframes emb-shine { 0% { background-position: -400px 0; } 100% { background-position: 400px 0; } }
.emb-wrap, .emb-wrap * { box-sizing: border-box; }
.emb-wrap { max-width: 760px; margin: 0 auto; padding: 1rem 1rem 2rem; display: flex; flex-direction: column; gap: .9rem; font-family: 'DM Sans', sans-serif; color: var(--fg-111827, #111827); }
.emb-head h2 { margin: 0; font-family: 'Cormorant Garamond', serif; font-size: 1.65rem; }
.emb-head p, .emb-help { margin: .25rem 0 0; font-size: .82rem; line-height: 1.5; color: var(--fg-64748b, #64748b); }
.emb-card { background: var(--bg-ffffff, #fff); border: 1px solid var(--bd-e2e8f0, #e2e8f0); border-radius: 20px; padding: 1rem; box-shadow: 0 10px 28px rgba(15,23,42,.07); animation: emb-in .35s ease both; display: flex; flex-direction: column; gap: .8rem; }
.emb-card h3 { margin: 0; font-size: .68rem; letter-spacing: .12em; text-transform: uppercase; color: var(--fg-64748b, #64748b); }
.emb-skel { height: 220px; border-radius: 20px; background: linear-gradient(90deg, var(--bg-f1f5f9, #f1f5f9) 0, var(--bg-e2e8f0, #e2e8f0) 200px, var(--bg-f1f5f9, #f1f5f9) 400px); background-size: 800px 100%; animation: emb-shine 1.4s linear infinite; }

.emb-previews { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) 84px; gap: .6rem; align-items: end; }
.emb-previews figure { margin: 0; min-width: 0; display: flex; flex-direction: column; gap: .35rem; animation: emb-pop .3s ease both; }
.emb-previews figcaption { font-size: .68rem; font-weight: 700; text-align: center; color: var(--fg-64748b, #64748b); }
.emb-mini-card, .emb-mini-profile, .emb-mini-menu { height: 78px; border-radius: 14px; position: relative; overflow: hidden; display: flex; align-items: center; }
.emb-mini-card { background: #fff; border: 1px solid #e2e8f0; gap: .45rem; padding: .6rem; }
.emb-mini-logo { width: 28px; height: 28px; border-radius: 50%; border: 2px solid rgba(15,61,46,.2); display: grid; place-items: center; flex-shrink: 0; font-weight: 800; font-size: .75rem; color: #0f3d2e; }
.emb-mini-name { flex: 1; min-width: 0; font-size: .56rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #0f3d2e; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
.emb-mini-flag { width: 32px; height: 22px; border-radius: 2px; flex-shrink: 0; align-self: flex-start; box-shadow: 0 2px 6px rgba(0,0,0,.14); }
.emb-mini-profile { background: linear-gradient(135deg, #0f3d2e 0%, #1b5e42 60%, #c89f3d 140%); gap: .5rem; padding: .6rem; }
.emb-mini-avatar { width: 34px; height: 34px; border-radius: 10px; background: rgba(255,255,255,.18); flex-shrink: 0; }
.emb-mini-lines { flex: 1; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.emb-mini-lines i { height: 6px; border-radius: 4px; background: rgba(255,255,255,.55); width: 80%; }
.emb-mini-lines i + i { width: 50%; background: rgba(255,255,255,.28); }
.emb-mini-stripe { position: absolute; top: 0; right: 0; bottom: 0; width: 6px; }
.emb-mini-badge { position: absolute; top: 6px; right: 6px; width: 22px; height: 22px; padding: 2px; border-radius: 7px; background: rgba(255,255,255,.92); }
.emb-mini-menu { justify-content: center; background: var(--bg-f1f5f9, #f1f5f9); }
.emb-mini-fab { width: 52px; height: 52px; border-radius: 50%; background: #64748B; box-shadow: 0 8px 20px rgba(0,0,0,.28), 0 0 0 3px #fff; display: grid; place-items: center; font-size: 26px; line-height: 1; }
.emb-mini-disc { width: 34px; height: 34px; border-radius: 50%; overflow: hidden; background: #fff; }
.emb-burger { display: flex; flex-direction: column; gap: 4px; width: 20px; }
.emb-burger i { height: 2px; border-radius: 2px; background: #fff; }
.emb-burger i:last-child { width: 62%; }

.emb-modes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .6rem; }
.emb-mode { display: flex; flex-direction: column; align-items: center; gap: .2rem; padding: .85rem .5rem; border-radius: 18px; border: 2px solid transparent; background: var(--bg-ffffff, #fff); box-shadow: 0 8px 20px rgba(15,23,42,.07); cursor: pointer; font: inherit; color: inherit; text-align: center; transition: transform .2s, border-color .2s, box-shadow .2s; }
.emb-mode:hover { transform: translateY(-2px); }
.emb-mode.on { border-color: #1b5e42; box-shadow: 0 12px 26px rgba(27,94,66,.22); }
.emb-mode-ico { font-size: 1.5rem; line-height: 1.2; }
.emb-mode strong { font-size: .8rem; }
.emb-mode small { font-size: .68rem; color: var(--fg-64748b, #64748b); }

.emb-input { width: 100%; min-height: 44px; padding: 0 .9rem; border-radius: 12px; border: 1.5px solid var(--bd-e2e8f0, #e2e8f0); background: var(--bg-ffffff, #fff); color: inherit; font: inherit; font-size: 16px; }
.emb-input:focus { outline: 2px solid #1b5e42; outline-offset: 1px; }
.emb-flags { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: .55rem; max-height: 360px; overflow-y: auto; padding: 2px; }
.emb-flag { display: flex; flex-direction: column; align-items: center; gap: .4rem; padding: .65rem .35rem; border-radius: 14px; border: 2px solid var(--bd-e2e8f0, #e2e8f0); background: var(--bg-ffffff, #fff); cursor: pointer; font: inherit; font-size: .74rem; font-weight: 700; color: inherit; text-align: center; transition: transform .15s, border-color .2s; }
.emb-flag:hover { transform: translateY(-2px); }
.emb-flag.on { border-color: #1b5e42; box-shadow: 0 8px 18px rgba(27,94,66,.2); }
.emb-flag-art { width: 54px; height: 36px; border-radius: 4px; box-shadow: 0 2px 8px rgba(0,0,0,.18); }

.emb-direction { display: grid; grid-template-columns: 1fr 1fr; gap: .4rem; padding: .3rem; border-radius: 14px; background: var(--bg-f1f5f9, #f1f5f9); }
.emb-direction button { min-height: 40px; border: 0; border-radius: 10px; background: transparent; font: inherit; font-size: .78rem; font-weight: 700; color: var(--fg-64748b, #64748b); cursor: pointer; }
.emb-direction button.on { background: var(--bg-ffffff, #fff); color: var(--fg-111827, #111827); box-shadow: 0 4px 10px rgba(15,23,42,.1); }
.emb-colors { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: .5rem; }
.emb-colors li { display: flex; align-items: center; gap: .6rem; padding: .5rem .6rem; border-radius: 14px; border: 1px solid var(--bd-e2e8f0, #e2e8f0); animation: emb-in .25s ease both; }
.emb-colors input[type="color"] { width: 52px; height: 40px; padding: 0; border: 0; border-radius: 10px; background: transparent; cursor: pointer; flex-shrink: 0; }
.emb-colors code { flex: 1; min-width: 0; font-size: .82rem; font-weight: 700; }
.emb-colors button { width: 40px; height: 40px; border-radius: 10px; border: 1px solid var(--bd-e2e8f0, #e2e8f0); background: var(--bg-ffffff, #fff); color: inherit; cursor: pointer; flex-shrink: 0; }
.emb-colors button.danger { color: var(--fg-b91c1c, #b91c1c); }
.emb-colors button:disabled, .emb-add:disabled { opacity: .4; cursor: not-allowed; }
.emb-add { min-height: 44px; border-radius: 12px; border: 1.5px dashed var(--bd-e2e8f0, #cbd5e1); background: transparent; color: inherit; font: inherit; font-weight: 700; font-size: .82rem; cursor: pointer; }

.emb-drop { display: flex; flex-direction: column; align-items: center; gap: .4rem; text-align: center; padding: 1.4rem 1rem; border-radius: 16px; border: 2px dashed var(--bd-e2e8f0, #cbd5e1); cursor: pointer; transition: border-color .2s; }
.emb-drop:hover, .emb-drop:focus-within { border-color: #1b5e42; }
.emb-drop.busy { opacity: .6; cursor: wait; }
.emb-drop input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.emb-drop-img { width: 120px; height: 80px; border-radius: 8px; }
.emb-drop strong { font-size: .88rem; }
.emb-drop small { font-size: .74rem; color: var(--fg-64748b, #64748b); }

.emb-err, .emb-ok { padding: .75rem .9rem; border-radius: 14px; font-size: .82rem; font-weight: 700; animation: emb-in .25s ease both; }
.emb-err { background: var(--bg-fef2f2, #fef2f2); color: var(--fg-b91c1c, #b91c1c); }
.emb-ok { background: var(--bg-ecfdf5, #ecfdf5); color: var(--fg-065f46, #065f46); }
.emb-actions { display: flex; justify-content: flex-end; gap: .6rem; }
.emb-actions button { min-height: 46px; padding: 0 1.3rem; border-radius: 14px; font: inherit; font-weight: 800; font-size: .85rem; cursor: pointer; transition: transform .15s; }
.emb-actions button:disabled { opacity: .45; cursor: not-allowed; }
.emb-cancel { border: 1.5px solid var(--bd-e2e8f0, #e2e8f0); background: var(--bg-ffffff, #fff); color: inherit; }
.emb-save { border: 0; background: linear-gradient(135deg, #0f3d2e, #1b5e42); color: #fff; box-shadow: 0 10px 22px rgba(27,94,66,.28); }
.emb-save:not(:disabled):hover { transform: translateY(-2px); }

@media (max-width: 560px) {
  .emb-wrap { padding: .85rem .75rem 2rem; }
  .emb-previews { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .emb-previews figure:first-child { grid-column: 1 / -1; }
  .emb-modes { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .emb-actions button { flex: 1; }
}
@media (prefers-reduced-motion: reduce) { .emb-wrap * { animation: none !important; transition: none !important; } }
`;
