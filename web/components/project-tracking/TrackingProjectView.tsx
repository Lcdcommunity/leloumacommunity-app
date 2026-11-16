// web/components/project-tracking/TrackingProjectView.tsx
//
// v1.1 — 🔥 CORRIGÉ : boutons « Export Excel » (respecte le filtre d'antenne en cours) et « Fiche
//   vierge PDF » (à imprimer pour la saisie sur le terrain), pour tous les rôles dans leur périmètre.
//
// v1.0 — 🆕 NOUVEAU : tableau de bord d'un projet suivi + liste des fiches (cartes, jamais de <table>).
//   • Statistiques (fiches, relevés, retards, terminées), répartition par état, répartition par antenne
//     (admins), filtres (recherche, échéances, état, antenne), « charger plus ».
//   • Le bouton « Nouvelle fiche » n'apparaît que pour un membre (canEdit renvoyé par l'API).
//
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  trackingApi, type FollowUpConfig, type ProjectDetail, type RecordCard,
} from '../../lib/project-tracking-api';
import { RecordSheet } from './RecordSheets';
import {
  Bar, Badge, C, EmptyState, ErrorBox, SkeletonList, StatCard, TONE_STYLE, TrackingStyles, btnGhost, btnPrimary,
  fmtDay, inputStyle, recordTitle, stateOption, trackingBase, type TrackingRole,
} from './tracking-ui';

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Erreur inattendue.');
const PAGE_SIZE = 20;

type Quick = 'all' | 'overdue' | 'soon' | 'ACTIVE' | 'COMPLETED' | 'CLOSED';
const QUICK: { id: Quick; label: string }[] = [
  { id: 'all', label: 'Toutes' },
  { id: 'overdue', label: '⏰ En retard' },
  { id: 'soon', label: 'À venir (30 j)' },
  { id: 'ACTIVE', label: 'En cours' },
  { id: 'COMPLETED', label: '✓ Terminées' },
  { id: 'CLOSED', label: 'Clôturées' },
];

function subtitle(config: FollowUpConfig, info: RecordCard['info']): string {
  const titleKeys = new Set(config.titleFieldKeys?.length ? config.titleFieldKeys : config.infoFields.slice(0, 2).map((f) => f.key));
  return config.infoFields
    .filter((f) => !titleKeys.has(f.key) && info[f.key] !== undefined && f.type !== 'textarea')
    .slice(0, 3)
    .map((f) => String(info[f.key]))
    .join(' · ');
}

export function TrackingProjectView({ role, projectId }: { role: TrackingRole; projectId: string }) {
  const base = trackingBase(role);
  const router = useRouter();

  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [detailError, setDetailError] = useState('');

  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [quick, setQuick] = useState<Quick>('all');
  const [stateFilter, setStateFilter] = useState('');
  const [antennaId, setAntennaId] = useState('');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<RecordCard[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [creating, setCreating] = useState(false);
  const [dl, setDl] = useState<'' | 'xlsx' | 'pdf'>('');
  const reqId = useRef(0);

  // (chaîne de promesses plutôt qu'async/await : évite l'erreur ESLint react-hooks/set-state-in-effect)
  const loadDetail = useCallback((): Promise<void> => {
    return trackingApi.project(projectId)
      .then((d) => { setDetail(d); setDetailError(''); })
      .catch((e: unknown) => { setDetailError(errMsg(e)); });
  }, [projectId]);

  useEffect(() => { void loadDetail(); }, [loadDetail]);

  // recherche : on attend 350 ms après la dernière frappe
  useEffect(() => {
    const t = setTimeout(() => { setQ(qInput.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [qInput]);

  useEffect(() => {
    const id = ++reqId.current;
    (async () => {
      setLoading(true);
      try {
        const res = await trackingApi.records(projectId, {
          q: q || undefined,
          due: quick === 'overdue' || quick === 'soon' ? quick : undefined,
          status: quick === 'ACTIVE' || quick === 'COMPLETED' || quick === 'CLOSED' ? quick : undefined,
          state: stateFilter || undefined,
          antennaId: antennaId || undefined,
          page,
          pageSize: PAGE_SIZE,
        });
        if (id !== reqId.current) return; // réponse périmée
        setItems((cur) => (page === 1 ? res.items : [...cur, ...res.items]));
        setTotal(res.total);
        setListError('');
      } catch (e) {
        if (id === reqId.current) setListError(errMsg(e));
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    })();
  }, [projectId, q, quick, stateFilter, antennaId, page]);

  function resetTo(fn: () => void) { fn(); setPage(1); }

  async function download(kind: 'xlsx' | 'pdf') {
    if (dl) return;
    setDl(kind);
    try {
      if (kind === 'xlsx') await trackingApi.downloadProjectXlsx(projectId, antennaId || undefined);
      else await trackingApi.downloadBlankPdf(projectId);
      setListError('');
    } catch (e) { setListError(errMsg(e)); } finally { setDl(''); }
  }

  if (detailError) return <div className="pt-wrap"><TrackingStyles /><ErrorBox message={detailError} onRetry={() => void loadDetail()} /><Link href={base} style={btnGhost}>← Retour</Link></div>;
  if (!detail) return <div className="pt-wrap"><TrackingStyles /><SkeletonList count={2} height={120} /></div>;

  const { stats, config } = detail;
  const states = stats.byState.filter((s) => s.value);
  const stateField = config.entryFields.find((f) => f.key === config.primaryEntryFieldKey);

  return (
    <div className="pt-wrap">
      <TrackingStyles />

      <div className="pt-card" style={{ display: 'grid', gap: '.8rem' }}>
        <Link href={base} style={{ color: C.muted, fontSize: '.8rem', fontWeight: 700, textDecoration: 'none' }}>← Projets suivis</Link>
        <div className="pt-between">
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, fontSize: 'clamp(1.15rem,4.2vw,1.55rem)', fontWeight: 900, color: C.text, overflowWrap: 'anywhere' }}>{detail.project.title}</h1>
            <div style={{ color: C.muted, fontSize: '.82rem', marginTop: '.2rem' }}>
              {detail.name}{detail.project.locationText ? ` · 📍 ${detail.project.locationText}` : ''}
            </div>
          </div>
          {!detail.isActive ? <Badge>Désactivé</Badge> : null}
        </div>
        <div className="pt-row">
          <button type="button" style={{ ...btnGhost, flex: '1 1 150px' }} disabled={!!dl} onClick={() => void download('xlsx')}>
            {dl === 'xlsx' ? 'Préparation…' : '📊 Export Excel'}
          </button>
          <button type="button" style={{ ...btnGhost, flex: '1 1 150px' }} disabled={!!dl} onClick={() => void download('pdf')}>
            {dl === 'pdf' ? 'Préparation…' : '🖨️ Fiche vierge (PDF)'}
          </button>
        </div>
        {detail.canEdit ? (
          <button type="button" style={{ ...btnPrimary, width: '100%' }} onClick={() => setCreating(true)}>
            ➕ Nouvelle fiche · {detail.subjectLabel}
          </button>
        ) : (
          <div style={{ fontSize: '.78rem', color: C.blue, background: C.blueBg, border: `1px solid ${C.blueBd}`, borderRadius: 12, padding: '.55rem .8rem', fontWeight: 700 }}>
            👁️ Consultation seule — la saisie est faite par les membres de l’antenne.
          </div>
        )}
      </div>

      <div className="pt-stats">
        <StatCard label="Fiches" value={stats.total} delay={0} />
        <StatCard label="Relevés saisis" value={`${stats.entries}/${stats.expectedEntries}`} tone="good" delay={60} />
        <StatCard label="En retard" value={stats.overdue} tone={stats.overdue > 0 ? 'bad' : 'none'} delay={120} />
        <StatCard label="Terminées" value={stats.completed} tone="good" delay={180} />
      </div>

      {stats.expectedEntries > 0 ? (
        <div className="pt-card" style={{ ['--d' as string]: '200ms' }}>
          <div className="pt-between" style={{ fontSize: '.78rem', fontWeight: 800, color: C.muted, marginBottom: '.4rem' }}>
            <span>Avancement global des relevés</span>
            <span>{Math.round((stats.entries / stats.expectedEntries) * 100)}%</span>
          </div>
          <Bar value={stats.entries} max={stats.expectedEntries} />
        </div>
      ) : null}

      {states.length > 0 ? (
        <div className="pt-card" style={{ ['--d' as string]: '240ms', display: 'grid', gap: '.65rem' }}>
          <div style={{ fontWeight: 900, color: C.text }}>{stateField?.label ?? 'État'} — dernier relevé</div>
          {states.map((s) => {
            const opt = stateOption(config, s.value);
            const tone = opt.tone ?? 'none';
            const active = stateFilter === s.value;
            return (
              <button key={s.value} type="button" onClick={() => resetTo(() => setStateFilter(active ? '' : String(s.value)))}
                aria-pressed={active}
                style={{ all: 'unset', cursor: 'pointer', display: 'grid', gap: '.3rem', padding: '.35rem .4rem', borderRadius: 12, background: active ? TONE_STYLE[tone].bg : 'transparent', outline: active ? `2px solid ${TONE_STYLE[tone].bar}` : 'none' }}>
                <div className="pt-between" style={{ fontSize: '.82rem', fontWeight: 700, color: C.text }}>
                  <span>{opt.label}</span><span style={{ color: TONE_STYLE[tone].color }}>{s.count}</span>
                </div>
                <Bar value={s.count} max={stats.total} tone={tone} />
              </button>
            );
          })}
        </div>
      ) : null}

      {role !== 'member' && stats.byAntenna.length > 1 ? (
        <div className="pt-card" style={{ ['--d' as string]: '280ms' }}>
          <div style={{ fontWeight: 900, color: C.text, marginBottom: '.55rem' }}>Par antenne</div>
          <div className="pt-chips">
            <button type="button" className="pt-chip" aria-pressed={antennaId === ''} onClick={() => resetTo(() => setAntennaId(''))}>Toutes</button>
            {stats.byAntenna.map((a) => (
              <button key={a.antennaId} type="button" className="pt-chip" aria-pressed={antennaId === a.antennaId}
                onClick={() => resetTo(() => setAntennaId(antennaId === a.antennaId ? '' : a.antennaId))}>
                {a.name} · {a.total}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="pt-card" style={{ display: 'grid', gap: '.7rem' }}>
        <input type="search" value={qInput} onChange={(e) => setQInput(e.target.value)} style={inputStyle}
          placeholder="🔎 Rechercher (nom, école, espèce…)" aria-label="Rechercher une fiche" />
        <div className="pt-chips" role="group" aria-label="Filtrer les fiches">
          {QUICK.map((c) => (
            <button key={c.id} type="button" className="pt-chip" aria-pressed={quick === c.id} onClick={() => resetTo(() => setQuick(c.id))}>{c.label}</button>
          ))}
        </div>
        {stateFilter ? (
          <div className="pt-row" style={{ fontSize: '.78rem', color: C.muted }}>
            Filtre état : <Badge tone={stateOption(config, stateFilter).tone ?? 'none'}>{stateOption(config, stateFilter).label}</Badge>
            <button type="button" style={{ ...btnGhost, minHeight: 32, padding: '.2rem .6rem', fontSize: '.74rem' }} onClick={() => resetTo(() => setStateFilter(''))}>Retirer</button>
          </div>
        ) : null}
      </div>

      {listError ? <ErrorBox message={listError} /> : null}

      {loading && items.length === 0 ? (
        <SkeletonList count={4} height={130} />
      ) : items.length === 0 && !listError ? (
        <EmptyState icon="🔍" title="Aucune fiche"
          text={q || quick !== 'all' || stateFilter || antennaId ? 'Aucune fiche ne correspond à ces filtres.' : detail.canEdit ? 'Crée la première fiche avec le bouton ci-dessus.' : 'Les membres n’ont pas encore saisi de fiche.'} />
      ) : (
        <>
          <div style={{ fontSize: '.78rem', color: C.muted, fontWeight: 700 }}>{total} fiche{total > 1 ? 's' : ''}</div>
          <div className="pt-grid">
            {items.map((r, i) => {
              const so = r.lastState ? stateOption(config, r.lastState) : null;
              const sub = subtitle(config, r.info);
              return (
                <Link key={r.id} href={`${base}/fiche/${r.id}`} className="pt-card pt-lift"
                  style={{ ['--d' as string]: `${Math.min(i % PAGE_SIZE, 8) * 45}ms`, display: 'grid', gap: '.6rem' }}>
                  <div className="pt-between">
                    <div style={{ minWidth: 0 }}>
                      <div className="pt-clamp" style={{ fontWeight: 900, color: C.text }}>{recordTitle(config, r.info)}</div>
                      {sub ? <div className="pt-clamp" style={{ fontSize: '.78rem', color: C.muted, marginTop: '.1rem' }}>{sub}</div> : null}
                    </div>
                    {r.status === 'COMPLETED' ? <Badge tone="good">✓ Terminée</Badge> : r.status === 'CLOSED' ? <Badge>Clôturée</Badge> : r.isOverdue ? <Badge tone="bad">⏰ En retard</Badge> : null}
                  </div>
                  <div className="pt-row">
                    {so ? <Badge tone={so.tone ?? 'none'}>{so.label}</Badge> : <Badge>Aucun relevé</Badge>}
                    {role !== 'member' && r.antenna ? <Badge>📍 {r.antenna.name}</Badge> : null}
                  </div>
                  <div>
                    <div className="pt-between" style={{ fontSize: '.7rem', color: C.muted, fontWeight: 700, marginBottom: '.25rem' }}>
                      <span>{r.entriesCount}/{r.totalCheckpoints} relevés</span>
                      <span>{r.nextDueAt && r.status === 'ACTIVE' ? `Prochain : ${fmtDay(r.nextDueAt)}` : `${config.referenceDateLabel} : ${fmtDay(r.referenceDate)}`}</span>
                    </div>
                    <Bar value={r.entriesCount} max={r.totalCheckpoints} tone={r.isOverdue ? 'bad' : 'good'} />
                  </div>
                </Link>
              );
            })}
          </div>
          {items.length < total ? (
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <button type="button" style={btnGhost} disabled={loading} onClick={() => setPage((p) => p + 1)}>
                {loading ? 'Chargement…' : `Voir plus (${total - items.length})`}
              </button>
            </div>
          ) : null}
        </>
      )}

      {creating ? (
        <RecordSheet projectId={projectId} config={config} subjectLabel={detail.subjectLabel}
          onClose={() => setCreating(false)}
          onSaved={(saved) => { setCreating(false); router.push(`${base}/fiche/${saved.id}`); }} />
      ) : null}
    </div>
  );
}
