// web/components/project-life/ProjectProgressCard.tsx
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : carte « Avancement » d'un projet — anneau de progression,
//   calendrier (temps écoulé, jours restants), jalons, couverture du financement et, pour l'équipe, les alertes
//   de cohérence (avancement vs calendrier vs budget). Lecture seule.
//
'use client';

import type { ProjectOverview } from '../../lib/project-life-api';
import { formatDate } from '../../lib/format';
import { Bar, LifeStyles, Ring } from './life-ui';

const LEVEL: Record<string, { color: string; bg: string; icon: string }> = {
  ALERT: { color: '#DC2626', bg: 'rgba(220,38,38,.10)', icon: '⛔' },
  WARN: { color: '#D97706', bg: 'rgba(245,158,11,.13)', icon: '⚠️' },
  INFO: { color: '#2563EB', bg: 'rgba(37,99,235,.09)', icon: 'ℹ️' },
};

export function ProjectProgressCard({ data }: { data: ProjectOverview }) {
  const sourceLabel = data.source === 'JOURNAL' ? 'dernier point du journal' : data.source === 'MILESTONES' ? 'jalons atteints' : null;
  const s = data.schedule;

  return (
    <div className="plf-card">
      <LifeStyles />
      <div className="plf-head">
        <span className="plf-title">Avancement</span>
        {data.milestones.late > 0 && (
          <span className="plf-chip" style={{ color: '#D97706', background: 'rgba(245,158,11,.14)' }}>
            {data.milestones.late} jalon{data.milestones.late > 1 ? 's' : ''} en retard
          </span>
        )}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}>
        <Ring percent={data.progressPercent} />
        <div style={{ flex: '1 1 200px', display: 'grid', gap: '.5rem', minWidth: 0 }}>
          {sourceLabel ? <div className="plf-row-sub">Calculé d&apos;après le {sourceLabel}.</div> : (
            <div className="plf-row-sub">Publiez une actualité avec un pourcentage, ou ajoutez des jalons, pour suivre l&apos;avancement.</div>
          )}
          {s.elapsedPercent !== null && (
            <div style={{ display: 'grid', gap: '.25rem' }}>
              <div className="plf-row-sub">Calendrier : {s.elapsedPercent} % du temps écoulé</div>
              <Bar percent={s.elapsedPercent} color="#64748B" />
            </div>
          )}
          {data.budgetPercent !== null && (
            <div style={{ display: 'grid', gap: '.25rem' }}>
              <div className="plf-row-sub">Budget : {data.budgetPercent} % consommé</div>
              <Bar percent={data.budgetPercent} color={data.budgetPercent >= 100 ? '#DC2626' : '#059669'} />
            </div>
          )}
        </div>
      </div>

      <div className="plf-kpis">
        <div className="plf-kpi">
          <span>Jalons</span>
          <b>{data.milestones.total === 0 ? '—' : `${data.milestones.done} / ${data.milestones.total}`}</b>
        </div>
        <div className="plf-kpi">
          <span>{s.overdue ? 'Fin dépassée' : 'Jours restants'}</span>
          <b style={s.overdue ? { color: '#DC2626' } : undefined}>{s.daysLeft === null ? '—' : Math.abs(s.daysLeft)}</b>
        </div>
        {data.funding.coveragePercent !== null && (
          <div className="plf-kpi"><span>Budget financé</span><b>{data.funding.coveragePercent} %</b></div>
        )}
        {data.milestones.next && (
          <div className="plf-kpi" style={{ gridColumn: 'span 2' }}>
            <span>Prochain jalon · {formatDate(data.milestones.next.dueDate)}</span>
            <b style={{ fontFamily: 'inherit' }}>{data.milestones.next.title}</b>
          </div>
        )}
      </div>

      {data.insights.length > 0 && (
        <div className="plf-list" aria-label="Alertes de cohérence">
          {data.insights.map((i) => {
            const l = LEVEL[i.level] ?? LEVEL.INFO;
            return (
              <div key={i.code} className="plf-note" style={{ background: l.bg, color: l.color, fontWeight: 700 }}>
                {l.icon} {i.message}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
