// web/components/candidacies/CandidatesLink.tsx
//
// v1.0 — 🆕 Page Élections : accès à « Les candidats » (invisible s'il n'y a personne à montrer).
//
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { candidaciesApi } from '../../lib/candidacies-api';

export function CandidatesLink() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    candidaciesApi
      .candidates()
      .then((lists) =>
        setCount(lists.reduce((n, l) => n + l.positions.reduce((m, p) => m + p.candidates.length, 0), 0)),
      )
      .catch(() => undefined);
  }, []);

  if (count === 0) return null;
  return (
    <Link href="/member/elections/candidats" className="cdl">
      <style>{`
        .cdl{display:flex;align-items:center;justify-content:space-between;gap:.75rem;width:100%;max-width:640px;margin:0 auto 1rem;padding:.8rem 1rem;border-radius:16px;border:1px solid var(--bd-e2e8f0,#E2E8F0);background:var(--bg-ffffff,#fff);color:var(--fg-0f172a,#0F172A);box-shadow:0 6px 18px rgba(15,23,42,.07);text-decoration:none;font-size:.86rem;font-weight:700}
        .cdl b{color:#6D28D9;white-space:nowrap}
      `}</style>
      <span>👥 Les candidats</span>
      <b>{count} à découvrir ›</b>
    </Link>
  );
}
