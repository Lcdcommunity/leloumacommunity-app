// web/components/project-life/ProjectPicker.tsx
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : sélecteur « Rattacher à un projet » (facultatif) pour les
//   formulaires de dépense : la dépense compte dans le budget RÉALISÉ du projet dès sa création. N'affiche que les
//   projets qui acceptent encore des dépenses (ni archivés ni annulés) ; masqué s'il n'y en a aucun.
//   Utilise les mêmes endpoints de liste que les pages Projets (GET /admin/projects ou /super-admin/projects).
//
'use client';

import { useEffect, useState } from 'react';
import { http } from '../../lib/http';
import { LifeStyles } from './life-ui';

interface ProjectOption { id: string; title: string; status: string; currency?: string | null }

export function ProjectPicker({
  value,
  onChange,
  endpoint = '/admin/projects',
  currency,
  disabled,
}: {
  value: string;
  onChange: (projectId: string) => void;
  /** Liste des projets du rôle : /admin/projects (admin d'antenne) ou /super-admin/projects (bureau). */
  endpoint?: string;
  /** Si fourni, ne propose que les projets dans cette devise (évite le refus serveur). */
  currency?: string;
  disabled?: boolean;
}) {
  const [options, setOptions] = useState<ProjectOption[]>([]);

  useEffect(() => {
    let alive = true;
    void http<{ items?: ProjectOption[] } | ProjectOption[]>(`${endpoint}?pageSize=200`)
      .then((res) => {
        if (!alive) return;
        const items = Array.isArray(res) ? res : res.items ?? [];
        setOptions(items.filter((p) => !['ARCHIVED', 'CANCELLED'].includes(p.status)));
      })
      .catch(() => { /* le champ est facultatif : sans liste, on le masque */ });
    return () => { alive = false; };
  }, [endpoint]);

  const shown = currency ? options.filter((p) => !p.currency || p.currency === currency) : options;
  if (shown.length === 0) return null;

  return (
    <label className="plf-label" style={{ display: 'grid', gap: '.3rem' }}>
      <LifeStyles />
      Rattacher à un projet (facultatif)
      <select className="plf-input" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">— Aucun projet —</option>
        {shown.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
      </select>
    </label>
  );
}
