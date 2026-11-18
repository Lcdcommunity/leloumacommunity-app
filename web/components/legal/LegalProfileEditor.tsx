// web/components/legal/LegalProfileEditor.tsx
//
// v1.0 — 🆕 NOUVEAU : éditeur du profil légal d'une association (champs variables + sections libres),
//   réutilisé par la page du super admin, la fiche association du Grand Chef et le formulaire de
//   déploiement. Cartes ombrées animées, jamais de <table>, mobile d'abord. Composants CONTRÔLÉS :
//   l'enregistrement et l'aperçu sont gérés par la page qui l'embarque.
//
'use client';

import React from 'react';
import type { LegalBundle, LegalFields, LegalProfileForm, LegalSectionForm } from '../../lib/legal-api';
import { LegalSectionsView, LEGAL_CSS } from './LegalSectionsView';

export const LEGAL_EDITOR_CSS = `
  .lge { display: grid; gap: 1rem; font-family: 'Inter', 'DM Sans', sans-serif; }
  .lge-card { background: var(--bg-ffffff, #fff); border: 1px solid var(--bd-e2e8f0, #E2E8F0); border-radius: 20px; padding: 1.1rem 1.15rem; box-shadow: 0 6px 24px rgba(15,23,42,.06); animation: lge-in .35s ease-out both; }
  .lge-card h3 { margin: 0 0 .25rem; font-size: 1rem; font-weight: 800; color: var(--fg-0f172a, #0F172A); display: flex; align-items: center; gap: .5rem; }
  .lge-hint { margin: 0 0 .9rem; font-size: .8rem; line-height: 1.5; color: var(--fg-64748b, #64748B); }
  .lge-grid { display: grid; gap: .75rem; grid-template-columns: 1fr; }
  @media (min-width: 640px) { .lge-grid.two { grid-template-columns: 1fr 1fr; } }
  .lge-field { display: grid; gap: .3rem; min-width: 0; }
  .lge-field label { font-size: .72rem; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: var(--fg-475569, #475569); }
  .lge-input, .lge-area { width: 100%; box-sizing: border-box; border: 1.5px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-f8fafc, #F8FAFC); color: var(--fg-0f172a, #0F172A); border-radius: 12px; padding: .65rem .8rem; font: inherit; font-size: .92rem; transition: border-color .15s, box-shadow .15s, background .15s; }
  .lge-area { min-height: 150px; resize: vertical; line-height: 1.55; }
  .lge-input:focus, .lge-area:focus { outline: none; border-color: #8B5CF6; background: var(--bg-ffffff, #fff); box-shadow: 0 0 0 3px rgba(139,92,246,.15); }
  .lge-lock { display: flex; gap: .6rem; align-items: flex-start; background: var(--bg-f5f3ff, #F5F3FF); border: 1px solid var(--bd-ddd6fe, #DDD6FE); border-radius: 14px; padding: .75rem .9rem; font-size: .82rem; line-height: 1.5; color: var(--fg-5b21b6, #5B21B6); }
  .lge-sec { border: 1px solid var(--bd-e2e8f0, #E2E8F0); border-radius: 16px; padding: .9rem; background: var(--bg-f8fafc, #F8FAFC); display: grid; gap: .7rem; animation: lge-in .3s ease-out both; }
  .lge-sec-head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
  .lge-sec-num { font-size: .7rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: #7C3AED; }
  .lge-tools { display: flex; gap: .35rem; }
  .lge-ico { border: none; cursor: pointer; width: 34px; height: 34px; border-radius: 10px; background: var(--bg-ffffff, #fff); color: var(--fg-334155, #334155); border: 1px solid var(--bd-e2e8f0, #E2E8F0); font-size: .95rem; }
  .lge-ico:disabled { opacity: .35; cursor: not-allowed; }
  .lge-ico.danger { color: #DC2626; }
  .lge-btn { border: none; cursor: pointer; font: inherit; font-weight: 700; font-size: .88rem; border-radius: 12px; padding: .7rem 1rem; display: inline-flex; align-items: center; justify-content: center; gap: .4rem; transition: transform .15s, box-shadow .15s; }
  .lge-btn:hover:not(:disabled) { transform: translateY(-1px); }
  .lge-btn:disabled { opacity: .55; cursor: not-allowed; }
  .lge-btn.primary { background: linear-gradient(135deg, #7C3AED, #C026D3); color: #fff; box-shadow: 0 6px 18px rgba(124,58,237,.3); }
  .lge-btn.soft { background: var(--bg-f1f5f9, #F1F5F9); color: var(--fg-0f172a, #0F172A); }
  .lge-syntax { margin: 0; padding: .7rem .85rem; border-radius: 12px; background: var(--bg-fffbeb, #FFFBEB); border: 1px solid var(--bd-fde68a, #FDE68A); color: var(--fg-92400e, #92400E); font-size: .76rem; line-height: 1.6; }
  .lge-syntax code { font-weight: 800; }
  @keyframes lge-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
`;

type FieldDef = { key: keyof LegalFields; label: string; placeholder?: string; wide?: boolean };

const IDENTITY: FieldDef[] = [
  { key: 'legalName', label: 'Dénomination officielle', wide: true },
  { key: 'displayName', label: "Nom d'usage" },
  { key: 'shortName', label: 'Sigle / nom court', placeholder: 'Ex. L.C.D.' },
  { key: 'purpose', label: 'Nature de l\'association (une phrase)', placeholder: 'Ex. une association à but non lucratif œuvrant pour…', wide: true },
];
const CONTACT: FieldDef[] = [
  { key: 'headOffice', label: 'Siège social', wide: true },
  { key: 'declaration', label: 'N° de déclaration / récépissé', wide: true },
  { key: 'phone', label: 'Téléphone' },
  { key: 'email', label: 'E-mail de contact' },
];
const REPRESENTATIVE: FieldDef[] = [
  { key: 'representativeName', label: 'Représentant légal', placeholder: 'Prénom Nom' },
  { key: 'representativeRole', label: 'Fonction', placeholder: 'Ex. Présidente' },
  { key: 'representativeLocation', label: 'Lieu', placeholder: 'Ex. France – Paris' },
];
const ADVANCED: FieldDef[] = [
  { key: 'contactService', label: 'Qui traite les demandes de données personnelles ?', placeholder: "le bureau de l'association", wide: true },
  { key: 'communicationScope', label: 'Communications officielles envoyées aux membres', placeholder: "convocations aux assemblées, actualités de l'association", wide: true },
  { key: 'transparencyBasis', label: 'Fondement de la transparence des cotisations', placeholder: "Conformément aux règles de transparence de l'association", wide: true },
];

function Fields({ defs, value, onChange, fallbacks }: {
  defs: FieldDef[];
  value: LegalProfileForm;
  onChange: (next: LegalProfileForm) => void;
  fallbacks?: Partial<Record<keyof LegalFields, string>>;
}) {
  return (
    <div className="lge-grid two">
      {defs.map((d) => (
        <div key={d.key} className="lge-field" style={d.wide ? { gridColumn: '1 / -1' } : undefined}>
          <label htmlFor={`lge-${d.key}`}>{d.label}</label>
          <input
            id={`lge-${d.key}`}
            className="lge-input"
            value={value[d.key]}
            onChange={(e) => onChange({ ...value, [d.key]: e.target.value })}
            placeholder={fallbacks?.[d.key] || d.placeholder}
            maxLength={d.key === 'shortName' ? 60 : 300}
            autoComplete="off"
          />
        </div>
      ))}
    </div>
  );
}

function newSection(): LegalSectionForm {
  return { id: `s${Date.now().toString(36)}`, title: '', body: '', kicker: '' };
}

export function LegalProfileEditor({ value, onChange, fallbacks, compact = false }: {
  value: LegalProfileForm;
  onChange: (next: LegalProfileForm) => void;
  /** Valeurs de repli (lues sur l'association) affichées en grisé quand un champ est vide. */
  fallbacks?: Partial<Record<keyof LegalFields, string>>;
  /** Formulaire de déploiement : masque les champs avancés (ils gardent leurs valeurs par défaut). */
  compact?: boolean;
}) {
  const setSection = (i: number, patch: Partial<LegalSectionForm>) =>
    onChange({ ...value, sections: value.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= value.sections.length) return;
    const next = value.sections.slice();
    [next[i], next[j]] = [next[j], next[i]];
    onChange({ ...value, sections: next });
  };
  const remove = (i: number) => onChange({ ...value, sections: value.sections.filter((_, j) => j !== i) });

  return (
    <div className="lge">
      <style>{LEGAL_EDITOR_CSS}</style>

      <div className="lge-lock">
        <span aria-hidden="true">🔒</span>
        <span>
          Les <b>hébergeurs</b>, le <b>crédit du développeur</b>, la <b>sécurité</b> et les <b>droits RGPD</b> sont
          gérés par la plateforme : ils sont identiques et à jour pour toutes les associations.
          Vous renseignez ici uniquement les informations de votre association.
        </span>
      </div>

      <div className="lge-card">
        <h3>🏛️ Identité</h3>
        <p className="lge-hint">Un champ laissé vide reprend la fiche de l&apos;association (ou est masqué) ; il n&apos;affiche jamais le texte d&apos;une autre association.</p>
        <Fields defs={IDENTITY} value={value} onChange={onChange} fallbacks={fallbacks} />
      </div>

      <div className="lge-card">
        <h3>📍 Siège &amp; contact</h3>
        <Fields defs={CONTACT} value={value} onChange={onChange} fallbacks={fallbacks} />
      </div>

      <div className="lge-card">
        <h3>🖋️ Représentant légal</h3>
        <p className="lge-hint">Affiché publiquement dans les mentions légales. Laissez vide pour ne rien afficher.</p>
        <Fields defs={REPRESENTATIVE} value={value} onChange={onChange} />
      </div>

      {!compact && (
        <div className="lge-card">
          <h3>⚙️ Politique de confidentialité (options)</h3>
          <p className="lge-hint">Facultatif : les formulations par défaut conviennent à la plupart des associations.</p>
          <Fields defs={ADVANCED} value={value} onChange={onChange} />
        </div>
      )}

      <div className="lge-card">
        <h3>📚 Sections libres</h3>
        <p className="lge-hint">
          Mission, gouvernance, commissions, ressources, antenne… Ces sections sont propres à votre association : elles
          s&apos;ajoutent à la suite des mentions légales et sont numérotées automatiquement.
        </p>
        <div style={{ display: 'grid', gap: '.75rem' }}>
          {value.sections.map((s, i) => (
            <div key={s.id} className="lge-sec">
              <div className="lge-sec-head">
                <span className="lge-sec-num">Section {i + 1}</span>
                <div className="lge-tools">
                  <button type="button" className="lge-ico" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Monter">↑</button>
                  <button type="button" className="lge-ico" onClick={() => move(i, 1)} disabled={i === value.sections.length - 1} aria-label="Descendre">↓</button>
                  <button type="button" className="lge-ico danger" onClick={() => remove(i)} aria-label="Supprimer la section">🗑</button>
                </div>
              </div>
              <div className="lge-field">
                <label htmlFor={`lge-t-${s.id}`}>Titre</label>
                <input id={`lge-t-${s.id}`} className="lge-input" value={s.title} maxLength={120} onChange={(e) => setSection(i, { title: e.target.value })} placeholder="Ex. Notre mission" />
              </div>
              <div className="lge-field">
                <label htmlFor={`lge-k-${s.id}`}>Sur-titre avec séparateur (facultatif)</label>
                <input id={`lge-k-${s.id}`} className="lge-input" value={s.kicker} maxLength={80} onChange={(e) => setSection(i, { kicker: e.target.value })} placeholder="Ex. Pour aller plus loin" />
              </div>
              <div className="lge-field">
                <label htmlFor={`lge-b-${s.id}`}>Texte</label>
                <textarea id={`lge-b-${s.id}`} className="lge-area" value={s.body} maxLength={8000} onChange={(e) => setSection(i, { body: e.target.value })} />
              </div>
            </div>
          ))}
          {value.sections.length < 12 && (
            <button type="button" className="lge-btn soft" onClick={() => onChange({ ...value, sections: [...value.sections, newSection()] })}>
              ＋ Ajouter une section
            </button>
          )}
          <p className="lge-syntax">
            <b>Mise en forme :</b> une ligne vide sépare deux paragraphes · <code>- </code>élément de liste ·{' '}
            <code>&gt; </code>encadré · <code>+ Titre | Texte</code> carte · <code>~ </code>devise en italique ·{' '}
            <code>**gras**</code> · <code>[libellé](https://…)</code> lien.
          </p>
        </div>
      </div>
    </div>
  );
}

/** Aperçu plein écran (feuille mobile / fenêtre bureau) des deux documents tels que le public les verra. */
export function LegalPreviewModal({ open, onClose, loading, error, bundle }: {
  open: boolean;
  onClose: () => void;
  loading?: boolean;
  error?: string | null;
  bundle: LegalBundle | null;
}) {
  const [tab, setTab] = React.useState<'mentions' | 'privacy'>('mentions');
  if (!open) return null;
  const doc = bundle ? bundle.documents[tab] : null;
  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(15,23,42,.6)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <style>{LEGAL_CSS}{`
        .lgp { width: 100%; max-width: 860px; max-height: 94vh; background: var(--bg-ffffff, #fff); color: var(--fg-111827, #111827); border-radius: 22px 22px 0 0; display: flex; flex-direction: column; box-shadow: 0 -10px 40px rgba(0,0,0,.3); animation: lge-in .3s ease-out both; }
        @media (min-width: 760px) { .lgp { border-radius: 22px; margin: 1.5rem; } }
        .lgp-tabs { display: flex; gap: .4rem; padding: .6rem 1rem; border-bottom: 1px solid var(--bd-e5e7eb, #E5E7EB); overflow-x: auto; }
        .lgp-tab { border: none; cursor: pointer; font: inherit; font-weight: 700; font-size: .82rem; padding: .5rem .9rem; border-radius: 999px; background: var(--bg-f1f5f9, #F1F5F9); color: var(--fg-334155, #334155); white-space: nowrap; }
        .lgp-tab.on { background: #7C3AED; color: #fff; }
        .lgp-body { overflow-y: auto; padding: 1.1rem 1.1rem 1.6rem; -webkit-overflow-scrolling: touch; }
        .lgp-title { font-family: 'Cormorant Garamond', serif; font-size: 1.8rem; font-weight: 700; margin: 0 0 .25rem; color: var(--fg-0f172a, #0F172A); line-height: 1.1; }
        .lgp-sub { margin: 0 0 1.4rem; font-size: .85rem; color: var(--fg-64748b, #64748B); }
        @keyframes lge-in { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
      `}</style>
      <div className="lgp" role="dialog" aria-modal="true" aria-label="Aperçu des mentions légales">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.75rem', padding: '.95rem 1.1rem', borderBottom: '1px solid var(--bd-e5e7eb, #E5E7EB)' }}>
          <b style={{ fontSize: '1rem' }}>Aperçu public</b>
          <button type="button" className="lge-ico" onClick={onClose} aria-label="Fermer">✕</button>
        </div>
        <div className="lgp-tabs">
          <button type="button" className={`lgp-tab${tab === 'mentions' ? ' on' : ''}`} onClick={() => setTab('mentions')}>Mentions légales</button>
          <button type="button" className={`lgp-tab${tab === 'privacy' ? ' on' : ''}`} onClick={() => setTab('privacy')}>Confidentialité</button>
        </div>
        <div className="lgp-body">
          {loading && <p>Génération de l&apos;aperçu…</p>}
          {error && <p style={{ color: '#B91C1C', fontWeight: 600 }}>{error}</p>}
          {doc && (
            <>
              <h1 className="lgp-title">{doc.title}</h1>
              <p className="lgp-sub">{doc.description ?? doc.badge ?? ''}</p>
              <LegalSectionsView doc={doc} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
