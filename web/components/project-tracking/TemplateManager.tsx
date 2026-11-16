// web/components/project-tracking/TemplateManager.tsx
//
// v1.1 — 🔥 CORRIGÉ : réglage « photos par relevé » (0 à 10, 0 = désactivé) dans l'éditeur de modèle.
//
// v1.0 — 🆕 NOUVEAU : gestion des modèles de fiche (super administrateur). Un modèle décrit les champs
//   d'identification, le calendrier des relevés et les champs saisis à chaque relevé : un nouveau type de
//   suivi (puits, élevage, formation…) se crée ici, sans toucher au code. Le modèle « Reboisement » est
//   fourni d'office. Modifier un modèle n'affecte pas les projets déjà activés (configuration copiée).
//
'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import {
  trackingApi, type FieldType, type FollowUpConfig, type FollowUpField, type TemplateItem, type Tone,
} from '../../lib/project-tracking-api';
import {
  Badge, C, EmptyState, ErrorBox, Sheet, SkeletonList, TrackingStyles, btnGhost, btnPrimary, inputStyle, labelStyle,
  trackingBase,
} from './tracking-ui';

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Erreur inattendue.');

const TYPE_LABEL: Record<FieldType, string> = {
  text: 'Texte court', textarea: 'Texte long', select: 'Liste de choix', number: 'Nombre', date: 'Date',
};
const TONE_WORD: Record<string, Tone> = { good: 'good', warn: 'warn', bad: 'bad' };

interface FieldDraft { key?: string; label: string; type: FieldType; required: boolean; optionsText: string }
interface CpDraft { key?: string; label: string; months: string }

function slugKey(label: string, used: Set<string>, fallback: string): string {
  let base = label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 28);
  if (!base) base = fallback;
  if (!/^[a-z]/.test(base)) base = `f_${base}`;
  let key = base;
  for (let i = 2; used.has(key); i++) key = `${base}_${i}`;
  used.add(key);
  return key;
}

function fieldToDraft(f: FollowUpField): FieldDraft {
  return {
    key: f.key, label: f.label, type: f.type, required: !!f.required,
    optionsText: (f.options ?? []).map((o) => (o.tone ? `${o.label} | ${o.tone}` : o.label)).join('\n'),
  };
}

function draftsToFields(drafts: FieldDraft[], usedInit: Set<string>, prefix: string): FollowUpField[] {
  const used = new Set(usedInit);
  drafts.forEach((d) => { if (d.key) used.add(d.key); });
  return drafts.map((d, i) => {
    const key = d.key ?? slugKey(d.label, used, `${prefix}${i + 1}`);
    const field: FollowUpField = { key, label: d.label.trim(), type: d.type, required: d.required };
    if (d.type === 'select') {
      const vals = new Set<string>();
      field.options = d.optionsText.split('\n').map((l) => l.trim()).filter(Boolean).map((line, j) => {
        const [labelPart, tonePart] = line.split('|').map((s) => s.trim());
        const value = slugKey(labelPart, vals, `option${j + 1}`);
        const tone = tonePart ? TONE_WORD[tonePart.toLowerCase()] : undefined;
        return { value, label: labelPart, ...(tone ? { tone } : {}) };
      });
    }
    return field;
  });
}

// ─── Liste ───────────────────────────────────────────────────────────────────

export function TemplateManager() {
  const base = trackingBase('super-admin');
  const [items, setItems] = useState<TemplateItem[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<TemplateItem | 'new' | null>(null);

  // (chaîne de promesses plutôt qu'async/await : évite l'erreur ESLint react-hooks/set-state-in-effect)
  const load = useCallback((): Promise<void> => {
    return trackingApi.templates()
      .then((r) => { setItems(r.items); setError(''); })
      .catch((e: unknown) => { setError(errMsg(e)); setItems((cur) => cur ?? []); });
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function toggle(t: TemplateItem) {
    try { await trackingApi.updateTemplate(t.id, { isActive: !t.isActive }); await load(); } catch (e) { setError(errMsg(e)); }
  }

  return (
    <div className="pt-wrap">
      <TrackingStyles />
      <div className="pt-card" style={{ display: 'grid', gap: '.7rem' }}>
        <Link href={base} style={{ color: C.muted, fontSize: '.8rem', fontWeight: 700, textDecoration: 'none' }}>← Projets suivis</Link>
        <h1 style={{ margin: 0, fontSize: 'clamp(1.15rem,4.2vw,1.5rem)', fontWeight: 900, color: C.text }}>Modèles de fiche 🧩</h1>
        <p style={{ margin: 0, color: C.muted, fontSize: '.86rem' }}>
          Un modèle définit les champs de la fiche et le calendrier des relevés. Modifier un modèle ne change pas les projets déjà suivis.
        </p>
        <button type="button" style={{ ...btnPrimary, width: '100%' }} onClick={() => setEditing('new')}>➕ Nouveau modèle</button>
      </div>

      {error ? <ErrorBox message={error} onRetry={() => void load()} /> : null}

      {items === null ? <SkeletonList count={2} height={130} /> : items.length === 0 && !error ? (
        <EmptyState icon="🧩" title="Aucun modèle" />
      ) : (
        <div className="pt-grid">
          {items.map((t, i) => (
            <div key={t.id} className="pt-card" style={{ ['--d' as string]: `${Math.min(i, 8) * 60}ms`, display: 'grid', gap: '.6rem', opacity: t.isActive ? 1 : 0.7 }}>
              <div className="pt-between">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 900, color: C.text, overflowWrap: 'anywhere' }}>{t.name}</div>
                  {t.description ? <div className="pt-clamp" style={{ color: C.muted, fontSize: '.8rem', marginTop: '.15rem' }}>{t.description}</div> : null}
                </div>
                {!t.isActive ? <Badge>Désactivé</Badge> : null}
              </div>
              <div className="pt-row">
                <Badge tone="good">{t.config.checkpoints.length} relevés</Badge>
                <Badge>{t.config.infoFields.length} champs fiche</Badge>
                <Badge>{t.usedByProjects} projet{t.usedByProjects > 1 ? 's' : ''}</Badge>
              </div>
              <div className="pt-row">
                <button type="button" style={{ ...btnGhost, minHeight: 40, fontSize: '.82rem' }} onClick={() => setEditing(t)}>✏️ Modifier</button>
                <button type="button" style={{ ...btnGhost, minHeight: 40, fontSize: '.82rem' }} onClick={() => void toggle(t)}>
                  {t.isActive ? 'Désactiver' : 'Réactiver'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing ? (
        <TemplateBuilder template={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); void load(); }} />
      ) : null}
    </div>
  );
}

// ─── Éditeur ─────────────────────────────────────────────────────────────────

function FieldEditor({
  title, drafts, setDrafts, allowRemoveLast = false,
}: { title: string; drafts: FieldDraft[]; setDrafts: (d: FieldDraft[]) => void; allowRemoveLast?: boolean }) {
  const patch = (i: number, p: Partial<FieldDraft>) => setDrafts(drafts.map((d, j) => (j === i ? { ...d, ...p } : d)));
  return (
    <fieldset style={{ border: `1px solid ${C.border}`, borderRadius: 14, padding: '.8rem', margin: 0, display: 'grid', gap: '.7rem', minWidth: 0 }}>
      <legend style={{ ...labelStyle, padding: '0 .4rem', margin: 0 }}>{title}</legend>
      {drafts.map((d, i) => (
        <div key={i} style={{ background: C.soft, border: `1px solid ${C.border}`, borderRadius: 12, padding: '.7rem', display: 'grid', gap: '.55rem' }}>
          <div className="pt-2col">
            <input style={inputStyle} value={d.label} placeholder="Libellé (ex. Nom de l'école)" aria-label="Libellé du champ" maxLength={80}
              onChange={(e) => patch(i, { label: e.target.value })} />
            <select style={inputStyle} value={d.type} aria-label="Type du champ" onChange={(e) => patch(i, { type: e.target.value as FieldType })}>
              {(Object.keys(TYPE_LABEL) as FieldType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </select>
          </div>
          {d.type === 'select' ? (
            <div>
              <textarea style={{ ...inputStyle, minHeight: 90, resize: 'vertical' }} value={d.optionsText} aria-label="Options de la liste"
                placeholder={'Une option par ligne\nVivant | good\nFragile | warn\nMort | bad'}
                onChange={(e) => patch(i, { optionsText: e.target.value })} />
              <div style={{ fontSize: '.72rem', color: C.muted, marginTop: '.25rem' }}>Ajoute « | good », « | warn » ou « | bad » pour colorer l’option.</div>
            </div>
          ) : null}
          <div className="pt-between" style={{ alignItems: 'center' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '.45rem', fontSize: '.84rem', color: C.text, fontWeight: 600 }}>
              <input type="checkbox" checked={d.required} onChange={(e) => patch(i, { required: e.target.checked })} /> Obligatoire
            </label>
            {drafts.length > 1 || allowRemoveLast ? (
              <button type="button" style={{ ...btnGhost, minHeight: 36, padding: '.2rem .7rem', fontSize: '.78rem', color: C.red }}
                onClick={() => setDrafts(drafts.filter((_, j) => j !== i))}>Retirer</button>
            ) : null}
          </div>
        </div>
      ))}
      <button type="button" style={{ ...btnGhost, minHeight: 40 }}
        onClick={() => setDrafts([...drafts, { label: '', type: 'text', required: false, optionsText: '' }])}>➕ Ajouter un champ</button>
    </fieldset>
  );
}

function TemplateBuilder({ template, onClose, onSaved }: { template: TemplateItem | null; onClose: () => void; onSaved: () => void }) {
  const cfg = template?.config;
  const [name, setName] = useState(template?.name ?? '');
  const [description, setDescription] = useState(template?.description ?? '');
  const [subjectLabel, setSubjectLabel] = useState(template?.subjectLabel ?? 'Fiche');
  const [referenceDateLabel, setReferenceDateLabel] = useState(cfg?.referenceDateLabel ?? 'Date de départ');
  const [info, setInfo] = useState<FieldDraft[]>(cfg?.infoFields.map(fieldToDraft) ?? [{ label: 'Nom', type: 'text', required: true, optionsText: '' }]);
  const [entry, setEntry] = useState<FieldDraft[]>(cfg?.entryFields.map(fieldToDraft) ?? [
    { label: 'État', type: 'select', required: true, optionsText: 'Bon | good\nMoyen | warn\nMauvais | bad' },
    { label: 'Observations', type: 'textarea', required: false, optionsText: '' },
  ]);
  const [cps, setCps] = useState<CpDraft[]>(cfg?.checkpoints.map((c) => ({ key: c.key, label: c.label, months: String(c.offsetMonths) })) ?? [
    { label: '1 mois', months: '1' }, { label: '3 mois', months: '3' }, { label: '6 mois', months: '6' }, { label: '12 mois', months: '12' },
  ]);
  const [primaryKey, setPrimaryKey] = useState(cfg?.primaryEntryFieldKey ?? '');
  const [maxPhotos, setMaxPhotos] = useState(String(cfg?.maxPhotosPerEntry ?? 4));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // sélection de l'état principal : valeur "#<index>" tant que les clés ne sont pas figées, sinon la clé existante
  const primaryValue = (() => {
    if (primaryKey.startsWith('#')) return primaryKey;
    const idx = entry.findIndex((d) => d.key && d.key === primaryKey);
    return idx >= 0 ? `#${idx}` : '';
  })();

  // champs « liste » des relevés proposables comme état principal (par libellé, la clé est figée à l'enregistrement)
  const selectDrafts = entry.map((d, i) => ({ d, i })).filter(({ d }) => d.type === 'select' && d.label.trim());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (info.some((d) => !d.label.trim()) || entry.some((d) => !d.label.trim())) throw new Error('Chaque champ doit avoir un libellé.');
      if (cps.some((c) => !c.label.trim() || c.months.trim() === '' || !Number.isInteger(Number(c.months)))) {
        throw new Error('Chaque relevé a besoin d’un libellé et d’un nombre entier de mois.');
      }
      const infoFields = draftsToFields(info, new Set(), 'champ');
      const entryFields = draftsToFields(entry, new Set(), 'releve');
      const cpUsed = new Set(cps.map((c) => c.key).filter((k): k is string => !!k));
      const checkpoints = cps.map((c) => ({
        key: c.key ?? slugKey(`m${c.months}`, cpUsed, 'm'),
        label: c.label.trim(),
        offsetMonths: Number(c.months),
      }));
      const primaryIdx = primaryValue === '' ? -1 : Number(primaryValue.slice(1));
      const keptTitleKeys = (cfg?.titleFieldKeys ?? []).filter((k) => infoFields.some((f) => f.key === k));
      const config: FollowUpConfig = {
        referenceDateLabel: referenceDateLabel.trim(),
        infoFields,
        checkpoints,
        entryFields,
        ...(primaryIdx >= 0 && entryFields[primaryIdx] ? { primaryEntryFieldKey: entryFields[primaryIdx].key } : {}),
        titleFieldKeys: keptTitleKeys.length ? keptTitleKeys : infoFields.slice(0, 2).map((f) => f.key),
        maxPhotosPerEntry: Math.max(0, Math.min(10, Number.parseInt(maxPhotos, 10) || 0)),
      };
      const body = { name: name.trim(), description: description.trim() || undefined, subjectLabel: subjectLabel.trim() || 'Fiche', config };
      if (template) await trackingApi.updateTemplate(template.id, { ...body, description: description.trim() });
      else await trackingApi.createTemplate(body);
      onSaved();
    } catch (err) {
      setError(errMsg(err));
      setBusy(false);
    }
  }

  return (
    <Sheet title={template ? 'Modifier le modèle' : 'Nouveau modèle'} onClose={onClose} busy={busy}>
      <form className="pt-form" onSubmit={submit}>
        <div className="pt-2col">
          <div>
            <label htmlFor="tpl-name" style={labelStyle}>Nom du modèle *</label>
            <input id="tpl-name" style={inputStyle} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label htmlFor="tpl-subject" style={labelStyle}>Une fiche = un(e)…</label>
            <input id="tpl-subject" style={inputStyle} maxLength={40} value={subjectLabel} onChange={(e) => setSubjectLabel(e.target.value)} placeholder="Arbre, Puits, Élève…" />
          </div>
        </div>
        <div>
          <label htmlFor="tpl-desc" style={labelStyle}>Description</label>
          <input id="tpl-desc" style={inputStyle} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div>
          <label htmlFor="tpl-ref" style={labelStyle}>Libellé de la date de départ *</label>
          <input id="tpl-ref" style={inputStyle} required maxLength={60} value={referenceDateLabel} onChange={(e) => setReferenceDateLabel(e.target.value)} placeholder="Date de plantation" />
        </div>

        <FieldEditor title="Champs de la fiche" drafts={info} setDrafts={setInfo} />

        <fieldset style={{ border: `1px solid ${C.border}`, borderRadius: 14, padding: '.8rem', margin: 0, display: 'grid', gap: '.6rem', minWidth: 0 }}>
          <legend style={{ ...labelStyle, padding: '0 .4rem', margin: 0 }}>Calendrier des relevés</legend>
          {cps.map((c, i) => (
            <div key={i} style={{ display: 'grid', gap: '.5rem', gridTemplateColumns: 'minmax(0,1fr) 96px auto', alignItems: 'center' }}>
              <input style={inputStyle} value={c.label} maxLength={60} placeholder="Libellé (ex. 3 mois)" aria-label="Libellé du relevé"
                onChange={(e) => setCps(cps.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <input style={inputStyle} value={c.months} inputMode="numeric" placeholder="Mois" aria-label="Mois après la date de départ"
                onChange={(e) => setCps(cps.map((x, j) => (j === i ? { ...x, months: e.target.value.replace(/[^0-9]/g, '') } : x)))} />
              <button type="button" aria-label="Retirer ce relevé" disabled={cps.length <= 1}
                style={{ ...btnGhost, minHeight: 44, width: 44, padding: 0, color: C.red }} onClick={() => setCps(cps.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          <div style={{ fontSize: '.72rem', color: C.muted }}>« Mois » = délai après la date de départ (ex. 12 = un an).</div>
          <button type="button" style={{ ...btnGhost, minHeight: 40 }} onClick={() => setCps([...cps, { label: '', months: '' }])}>➕ Ajouter un relevé</button>
        </fieldset>

        <FieldEditor title="Champs de chaque relevé" drafts={entry} setDrafts={setEntry} />

        <div>
          <label htmlFor="tpl-primary" style={labelStyle}>Champ « état » (résumé et statistiques)</label>
          <select id="tpl-primary" style={inputStyle} value={primaryValue} onChange={(e) => setPrimaryKey(e.target.value)}>
            <option value="">Aucun</option>
            {selectDrafts.map(({ d, i }) => <option key={i} value={`#${i}`}>{d.label}</option>)}
          </select>
        </div>

        <div>
          <label htmlFor="tpl-photos" style={labelStyle}>Photos par relevé</label>
          <select id="tpl-photos" style={inputStyle} value={maxPhotos} onChange={(e) => setMaxPhotos(e.target.value)}>
            <option value="0">Aucune (désactivées)</option>
            {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n} photo{n > 1 ? 's' : ''} maximum</option>)}
          </select>
        </div>

        {error ? <div role="alert" style={{ color: C.red, fontSize: '.86rem', fontWeight: 700 }}>{error}</div> : null}
        <div className="pt-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" style={btnGhost} onClick={onClose} disabled={busy}>Annuler</button>
          <button type="submit" style={{ ...btnPrimary, opacity: busy ? 0.7 : 1 }} disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer le modèle'}</button>
        </div>
      </form>
    </Sheet>
  );
}
