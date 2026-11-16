// web/components/project-tracking/RecordSheets.tsx
//
// v1.1 — 🔥 CORRIGÉ : EntrySheet gère les photos du relevé (PhotoPicker, plafond `followUp.maxPhotos`) ;
//   l'enregistrement est bloqué pendant l'envoi d'une photo et `photoIds` n'est envoyé que si la
//   liste a été modifiée (sinon les photos existantes restent intactes).
//
// v1.0 — 🆕 NOUVEAU : feuilles de saisie du suivi de projet (réservées aux membres) :
//   • RecordSheet : créer / modifier une fiche (champs d'identification + date de départ),
//   • EntrySheet  : saisir / corriger un relevé (date d'observation + champs du relevé).
//   Les champs viennent de la configuration du modèle (voir backend follow-up.types.ts).
//
'use client';

import React, { useRef, useState } from 'react';
import {
  trackingApi,
  type FollowUpConfig,
  type PhotoRef,
  type RecordDetail,
  type TimelineItem,
} from '../../lib/project-tracking-api';
import {
  C, DynamicField, Sheet, btnGhost, btnPrimary, cleanValues, fmtDay, inputStyle, labelStyle, todayInput, toDayInput,
} from './tracking-ui';
import { PhotoPicker } from './PhotoUI';

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Erreur inattendue.');

function toStrings(values: Record<string, string | number> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(values ?? {})) out[k] = String(v);
  return out;
}

// ─── Fiche ───────────────────────────────────────────────────────────────────

export function RecordSheet({
  projectId, config, subjectLabel, record, onClose, onSaved,
}: {
  projectId: string;
  config: FollowUpConfig;
  subjectLabel: string;
  /** Présent = modification, absent = création. */
  record?: RecordDetail;
  onClose: () => void;
  onSaved: (saved: RecordDetail) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => toStrings(record?.info));
  const [referenceDate, setReferenceDate] = useState(toDayInput(record?.referenceDate) || todayInput());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const locked = !!record && record.entriesCount > 0; // la date de départ ne change plus une fois des relevés saisis

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const info = cleanValues(values);
      const saved = record
        ? await trackingApi.updateRecord(record.id, { info, ...(locked ? {} : { referenceDate }) })
        : await trackingApi.createRecord(projectId, { info, referenceDate });
      onSaved(saved);
    } catch (err) {
      setError(errMsg(err));
      setBusy(false);
    }
  }

  return (
    <Sheet title={record ? `Modifier la fiche` : `Nouvelle fiche · ${subjectLabel}`} onClose={onClose} busy={busy}>
      <form className="pt-form" onSubmit={submit}>
        {config.infoFields.map((f) => (
          <DynamicField key={f.key} field={f} value={values[f.key]} disabled={busy}
            onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />
        ))}
        <div>
          <label htmlFor="ptf-ref" style={labelStyle}>{config.referenceDateLabel} <span style={{ color: C.red }}>*</span></label>
          <input id="ptf-ref" type="date" required disabled={busy || locked} value={referenceDate}
            onChange={(e) => setReferenceDate(e.target.value)} style={inputStyle} />
          <div style={{ fontSize: '.74rem', color: C.muted, marginTop: '.3rem' }}>
            {locked
              ? 'Cette date ne peut plus changer : des relevés sont déjà saisis.'
              : 'Les dates des relevés (1 mois, 3 mois…) se calculent à partir de cette date.'}
          </div>
        </div>
        {error ? <div role="alert" style={{ color: C.red, fontSize: '.86rem', fontWeight: 700 }}>{error}</div> : null}
        <div className="pt-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" style={btnGhost} onClick={onClose} disabled={busy}>Annuler</button>
          <button type="submit" style={{ ...btnPrimary, opacity: busy ? 0.7 : 1 }} disabled={busy}>
            {busy ? 'Enregistrement…' : record ? 'Enregistrer' : 'Créer la fiche'}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

// ─── Relevé ──────────────────────────────────────────────────────────────────

export function EntrySheet({
  record, item, onClose, onSaved,
}: {
  record: RecordDetail;
  item: TimelineItem;
  onClose: () => void;
  onSaved: (saved: RecordDetail) => void;
}) {
  const config = record.followUp.config;
  const [values, setValues] = useState<Record<string, string>>(() => toStrings(item.entry?.data));
  const [observedAt, setObservedAt] = useState(toDayInput(item.entry?.observedAt) || todayInput());
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const maxPhotos = record.followUp.maxPhotos ?? 0;
  // null = photos non modifiées (on n'envoie pas photoIds)
  const photosRef = useRef<PhotoRef[] | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || uploading) return;
    setBusy(true);
    setError('');
    try {
      const saved = await trackingApi.saveEntry(record.id, item.key, {
        data: cleanValues(values),
        observedAt,
        ...(photosRef.current ? { photoIds: photosRef.current.map((p) => p.id) } : {}),
      });
      onSaved(saved);
    } catch (err) {
      setError(errMsg(err));
      setBusy(false);
    }
  }

  return (
    <Sheet title={`Relevé · ${item.label}`} onClose={onClose} busy={busy}>
      <div style={{ fontSize: '.8rem', color: C.muted, marginBottom: '.8rem' }}>
        Prévu le <strong style={{ color: C.text }}>{fmtDay(item.dueDate)}</strong>
      </div>
      <form className="pt-form" onSubmit={submit}>
        <div>
          <label htmlFor="ptf-obs" style={labelStyle}>Date d&apos;observation <span style={{ color: C.red }}>*</span></label>
          <input id="ptf-obs" type="date" required disabled={busy} value={observedAt} max={todayInput()}
            min={toDayInput(record.referenceDate)} onChange={(e) => setObservedAt(e.target.value)} style={inputStyle} />
        </div>
        {config.entryFields.map((f) => (
          <DynamicField key={f.key} field={f} value={values[f.key]} disabled={busy}
            onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />
        ))}
        {maxPhotos > 0 ? (
          <PhotoPicker initial={item.entry?.photos ?? []} maxPhotos={maxPhotos} disabled={busy}
            onChange={(list) => { photosRef.current = list; }} onBusyChange={setUploading} />
        ) : null}
        {error ? <div role="alert" style={{ color: C.red, fontSize: '.86rem', fontWeight: 700 }}>{error}</div> : null}
        <div className="pt-row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" style={btnGhost} onClick={onClose} disabled={busy}>Annuler</button>
          <button type="submit" style={{ ...btnPrimary, opacity: busy || uploading ? 0.7 : 1 }} disabled={busy || uploading}>
            {busy ? 'Enregistrement…' : uploading ? 'Envoi de la photo…' : item.entry ? 'Mettre à jour' : 'Enregistrer le relevé'}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
