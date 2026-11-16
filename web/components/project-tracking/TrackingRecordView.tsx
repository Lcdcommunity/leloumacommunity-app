// web/components/project-tracking/TrackingRecordView.tsx
//
// v1.1 — 🔥 CORRIGÉ : photos de chaque relevé (galerie + visionneuse) et bouton « Fiche PDF » (fiche
//   imprimable, disponible pour tous les rôles en consultation).
//
// v1.0 — 🆕 NOUVEAU : une fiche de suivi (ex. « un arbre ») et sa frise de relevés (1, 3, 6, 12 mois…).
//   • Le membre de l'antenne saisit / corrige les relevés, modifie, clôture ou supprime (fiche vierge) la fiche.
//   • Les admins (antenne / super) voient exactement la même fiche en consultation seule.
//   Cartes ombrées + frise verticale animée, aucune <table>.
//
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import { trackingApi, type RecordDetail, type TimelineItem, type TimelineState } from '../../lib/project-tracking-api';
import { EntrySheet, RecordSheet } from './RecordSheets';
import { PhotoGallery } from './PhotoUI';
import {
  Bar, Badge, C, ErrorBox, SkeletonList, TONE_STYLE, TrackingStyles, btnDanger, btnGhost, btnPrimary,
  fmtDay, optionLabel, recordTitle, stateOption, trackingBase, type TrackingRole,
} from './tracking-ui';

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Erreur inattendue.');

const STATE_UI: Record<TimelineState, { label: string; dot: string; tone: 'good' | 'warn' | 'bad' | 'none' }> = {
  done: { label: 'Saisi', dot: '#10B981', tone: 'good' },
  overdue: { label: 'En retard', dot: '#EF4444', tone: 'bad' },
  soon: { label: 'Bientôt', dot: '#F59E0B', tone: 'warn' },
  upcoming: { label: 'À venir', dot: '#94A3B8', tone: 'none' },
};

export function TrackingRecordView({ role, recordId }: { role: TrackingRole; recordId: string }) {
  const base = trackingBase(role);
  const router = useRouter();
  const [rec, setRec] = useState<RecordDetail | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [entryFor, setEntryFor] = useState<TimelineItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  // (chaîne de promesses plutôt qu'async/await : évite l'erreur ESLint react-hooks/set-state-in-effect)
  const load = useCallback((): Promise<void> => {
    return trackingApi.record(recordId)
      .then((r) => { setRec(r); setError(''); })
      .catch((e: unknown) => { setError(errMsg(e)); });
  }, [recordId]);

  useEffect(() => { void load(); }, [load]);

  if (error && !rec) {
    return <div className="pt-wrap"><TrackingStyles /><ErrorBox message={error} onRetry={() => void load()} /><Link href={base} style={btnGhost}>← Retour</Link></div>;
  }
  if (!rec) return <div className="pt-wrap"><TrackingStyles /><SkeletonList count={2} height={140} /></div>;

  const { config } = rec.followUp;
  const back = `${base}/projet/${rec.followUp.projectId}`;
  const so = rec.lastState ? stateOption(config, rec.lastState) : null;
  const closed = rec.status === 'CLOSED';

  async function toggleClosed() {
    if (!rec) return;
    if (!closed && !window.confirm('Clôturer cette fiche ? Plus aucun relevé ne pourra être saisi (tu pourras la rouvrir).')) return;
    setBusy(true);
    try {
      setRec(await trackingApi.updateRecord(rec.id, { closed: !closed }));
      setError('');
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  async function downloadPdf() {
    if (!rec || pdfBusy) return;
    setPdfBusy(true);
    try {
      await trackingApi.downloadRecordPdf(rec.id);
      setError('');
    } catch (e) { setError(errMsg(e)); } finally { setPdfBusy(false); }
  }

  async function remove() {
    if (!rec || !window.confirm('Supprimer définitivement cette fiche ?')) return;
    setBusy(true);
    try {
      await trackingApi.deleteRecord(rec.id);
      router.push(back);
    } catch (e) { setError(errMsg(e)); setBusy(false); }
  }

  return (
    <div className="pt-wrap">
      <TrackingStyles />

      <div className="pt-card" style={{ display: 'grid', gap: '.8rem' }}>
        <Link href={back} style={{ color: C.muted, fontSize: '.8rem', fontWeight: 700, textDecoration: 'none' }}>← {rec.followUp.projectTitle}</Link>
        <div className="pt-between">
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '.68rem', fontWeight: 800, letterSpacing: '.09em', textTransform: 'uppercase', color: C.green }}>{rec.followUp.subjectLabel}</div>
            <h1 style={{ margin: '.1rem 0 0', fontSize: 'clamp(1.15rem,4.2vw,1.5rem)', fontWeight: 900, color: C.text, overflowWrap: 'anywhere' }}>
              {recordTitle(config, rec.info, rec.followUp.subjectLabel)}
            </h1>
          </div>
          <div className="pt-row" style={{ justifyContent: 'flex-end' }}>
            {rec.status === 'COMPLETED' ? <Badge tone="good">✓ Terminée</Badge> : closed ? <Badge>Clôturée</Badge> : rec.isOverdue ? <Badge tone="bad">⏰ En retard</Badge> : null}
            {so ? <Badge tone={so.tone ?? 'none'}>{so.label}</Badge> : null}
          </div>
        </div>

        <div>
          <div className="pt-between" style={{ fontSize: '.72rem', color: C.muted, fontWeight: 700, marginBottom: '.3rem' }}>
            <span>{rec.entriesCount}/{rec.totalCheckpoints} relevés</span>
            <span>{Math.round((rec.entriesCount / Math.max(rec.totalCheckpoints, 1)) * 100)}%</span>
          </div>
          <Bar value={rec.entriesCount} max={rec.totalCheckpoints} tone={rec.isOverdue ? 'bad' : 'good'} />
        </div>

        <div style={{ display: 'grid', gap: '.6rem', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,200px),1fr))' }}>
          {config.infoFields.map((f) => (
            rec.info[f.key] === undefined ? null : (
              <div key={f.key} style={{ background: C.soft, border: `1px solid ${C.border}`, borderRadius: 12, padding: '.55rem .7rem', minWidth: 0 }}>
                <div style={{ fontSize: '.62rem', fontWeight: 800, letterSpacing: '.07em', textTransform: 'uppercase', color: C.muted }}>{f.label}</div>
                <div style={{ fontWeight: 700, color: C.text, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{optionLabel(f, rec.info[f.key])}</div>
              </div>
            )
          ))}
          <div style={{ background: C.soft, border: `1px solid ${C.border}`, borderRadius: 12, padding: '.55rem .7rem' }}>
            <div style={{ fontSize: '.62rem', fontWeight: 800, letterSpacing: '.07em', textTransform: 'uppercase', color: C.muted }}>{config.referenceDateLabel}</div>
            <div style={{ fontWeight: 700, color: C.text }}>{fmtDay(rec.referenceDate)}</div>
          </div>
        </div>

        <div style={{ fontSize: '.76rem', color: C.muted }}>
          {rec.antenna ? `📍 ${rec.antenna.name}` : ''}{rec.createdBy ? ` · créée par ${rec.createdBy.firstName} ${rec.createdBy.lastName}` : ''}
        </div>

        {rec.canEdit ? (
          <div className="pt-row">
            <button type="button" style={btnGhost} disabled={busy || pdfBusy} onClick={() => void downloadPdf()}>{pdfBusy ? '…' : '🖨️ Fiche PDF'}</button>
            <button type="button" style={btnGhost} disabled={busy} onClick={() => setEditing(true)}>✏️ Modifier</button>
            <button type="button" style={btnGhost} disabled={busy} onClick={() => void toggleClosed()}>{closed ? '↩︎ Rouvrir' : '🔒 Clôturer'}</button>
            {rec.canDelete ? <button type="button" style={btnDanger} disabled={busy} onClick={() => void remove()}>🗑️ Supprimer</button> : null}
          </div>
        ) : (
          <div className="pt-row">
            <button type="button" style={btnGhost} disabled={pdfBusy} onClick={() => void downloadPdf()}>{pdfBusy ? '…' : '🖨️ Fiche PDF'}</button>
            <div style={{ fontSize: '.78rem', color: C.blue, background: C.blueBg, border: `1px solid ${C.blueBd}`, borderRadius: 12, padding: '.55rem .8rem', fontWeight: 700 }}>
              👁️ Consultation seule
            </div>
          </div>
        )}
      </div>

      {error ? <ErrorBox message={error} /> : null}

      <div style={{ fontWeight: 900, color: C.text, fontSize: '1.05rem' }}>Relevés</div>
      <div className="pt-rail">
        {rec.timeline.map((t, i) => {
          const ui = STATE_UI[t.state];
          const stateField = config.entryFields.find((f) => f.key === config.primaryEntryFieldKey);
          const primaryValue = stateField && t.entry ? String(t.entry.data[stateField.key] ?? '') : '';
          const po = primaryValue ? stateOption(config, primaryValue) : null;
          const dot = po?.tone ? TONE_STYLE[po.tone].bar : ui.dot;
          return (
            <div key={t.key} className="pt-card" style={{ ['--d' as string]: `${Math.min(i, 10) * 55}ms`, position: 'relative', display: 'grid', gap: '.6rem' }}>
              <span className={`pt-dot${t.state === 'overdue' ? ' pt-pulse' : ''}`} style={{ ['--dot' as string]: dot }} aria-hidden="true" />
              <div className="pt-between">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 900, color: C.text }}>{t.label}</div>
                  <div style={{ fontSize: '.76rem', color: C.muted }}>Prévu le {fmtDay(t.dueDate)}</div>
                </div>
                <div className="pt-row" style={{ justifyContent: 'flex-end' }}>
                  {po ? <Badge tone={po.tone ?? 'none'}>{po.label}</Badge> : null}
                  <Badge tone={ui.tone}>{ui.label}</Badge>
                </div>
              </div>

              {t.entry ? (
                <div style={{ display: 'grid', gap: '.45rem' }}>
                  {config.entryFields.filter((f) => f.key !== config.primaryEntryFieldKey && t.entry!.data[f.key] !== undefined).map((f) => (
                    <div key={f.key}>
                      <div style={{ fontSize: '.62rem', fontWeight: 800, letterSpacing: '.07em', textTransform: 'uppercase', color: C.muted }}>{f.label}</div>
                      <div style={{ color: C.text, fontSize: '.9rem', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{optionLabel(f, t.entry!.data[f.key])}</div>
                    </div>
                  ))}
                  {t.entry.photos?.length ? <PhotoGallery photos={t.entry.photos} /> : null}
                  <div style={{ fontSize: '.72rem', color: C.faint }}>
                    Observé le {fmtDay(t.entry.observedAt)}
                    {t.entry.recordedBy ? ` · ${t.entry.recordedBy.firstName} ${t.entry.recordedBy.lastName}` : ''}
                  </div>
                </div>
              ) : null}

              {rec.canEdit && !closed ? (
                <div>
                  <button type="button" style={t.entry ? { ...btnGhost, minHeight: 40, fontSize: '.82rem' } : { ...btnPrimary, minHeight: 42, fontSize: '.85rem' }}
                    onClick={() => setEntryFor(t)}>
                    {t.entry ? '✏️ Corriger le relevé' : '📝 Saisir le relevé'}
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {editing ? (
        <RecordSheet projectId={rec.followUp.projectId} config={config} subjectLabel={rec.followUp.subjectLabel} record={rec}
          onClose={() => setEditing(false)} onSaved={(saved) => { setRec(saved); setEditing(false); }} />
      ) : null}
      {entryFor ? (
        <EntrySheet record={rec} item={entryFor} onClose={() => setEntryFor(null)}
          onSaved={(saved) => { setRec(saved); setEntryFor(null); }} />
      ) : null}
    </div>
  );
}
