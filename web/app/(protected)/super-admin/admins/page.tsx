// web/app/(protected)/super-admin/admins/page.tsx
//
// 🌙 MODE SOMBRE (correctif) : fonds clairs oubliés (dégradés, rgba quasi blancs, palettes locales) convertis en variables --bg-*/--bgc-* (palette dans app/theme-dark.css). Mode clair strictement identique.
//
// v1.2 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
//
// v1.1 — 🔥 LINT (react-hooks/set-state-in-effect, React 19) : un useEffect appelait
//   setState (directement ou via load()) de façon synchrone dans son corps, ce que
//   la règle signale comme source de rendus en cascade. L'appel est différé via
//   queueMicrotask (même pattern que admin/contributions/page.tsx). Aucun
//   changement fonctionnel ni visuel.
//
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '../../../../components/layout/AppShell';
import type { UserSummary } from '../../../../types/user';
import { formatDate, fullName } from '../../../../lib/format';
import { superAdminApi } from '../../../../lib/super-admin-api';

function AvatarIcon({ firstName, lastName }: { firstName: string; lastName: string }) {
  const initials = `${firstName.charAt(0) || ''}${lastName.charAt(0) || ''}`.toUpperCase();
  return (
    <div style={{
      width: 36, height: 36, borderRadius: 12, flexShrink: 0,
      background: 'linear-gradient(135deg,#1D4ED8,#3B82F6)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: 'white', fontFamily: "'DM Sans',sans-serif",
      fontSize: '.85rem', fontWeight: 800,
      boxShadow: '0 3px 8px rgba(37,99,235,.3)',
    }}>
      {initials}
    </div>
  );
}

const STATUS_MAP: Record<string, { label: string; color: string; bg: string; border: string }> = {
  ACTIVE: { label: 'Actif', color: 'var(--fg-059669, #059669)', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)' },
  SUSPENDED: { label: 'Suspendu', color: 'var(--fg-dc2626, #DC2626)', bg: 'var(--bg-fef2f2, #FEF2F2)', border: 'var(--bd-fecaca, #FECACA)' },
  PENDING_APPROVAL: { label: 'En attente', color: 'var(--fg-d97706, #D97706)', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
};

function StatusBadge({ status }: { status: string }) {
  const s = STATUS_MAP[status] || { label: status, color: 'var(--fg-6b7280, #6B7280)', bg: 'var(--bg-f3f4f6, #F3F4F6)', border: 'var(--bd-e5e7eb, #E5E7EB)' };
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '.28rem', fontSize: '.68rem', fontWeight: 900, color: s.color, background: s.bg, border: `1px solid ${s.border}`, borderRadius: 99, padding: '.2rem .6rem', whiteSpace: 'nowrap', letterSpacing: '.04em' }}>
      <span style={{ width: 5, height: 5, borderRadius: '50%', background: s.color, flexShrink: 0 }} />
      {s.label}
    </span>
  );
}

export default function SuperAdminAdminsPage() {
  const router = useRouter();
  const [items, setItems] = useState<UserSummary[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (qVal?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await superAdminApi.listAntennaAdmins({ page: 1, pageSize: 100, q: qVal ?? q });
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement des administrateurs');
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    queueMicrotask(() => { void load(''); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const total = items.length;
  const activeCount = items.filter((u) => u.status === 'ACTIVE').length;
  const suspendedCount = items.filter((u) => u.status === 'SUSPENDED').length;
  const pendingCount = items.filter((u) => u.status === 'PENDING_APPROVAL').length; // NOUVEAU: Comptes en attente

  return (
    <AppShell title="Admins d'antenne">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;600;700&family=DM+Sans:wght@400;500;600;700;800&family=DM+Mono:wght@500;600&display=swap');
        
        .sad-wrap {
          font-family: 'DM Sans', sans-serif;
          padding: clamp(1.25rem, 3vw, 2rem);
          max-width: 1200px; margin: 0 auto;
          box-sizing: border-box; width: 100%;
        }

        /* ── Header révisé pour inclure le bouton ── */
        .sad-header {
          display: flex; justify-content: space-between; align-items: flex-end;
          margin-bottom: 1.5rem; flex-wrap: wrap; gap: 1rem;
          opacity: 0; transform: translateY(10px); animation: sadin .5s .04s cubic-bezier(.22,1,.36,1) forwards;
        }
        .sad-header-text { display: flex; flex-direction: column; }
        .sad-eyebrow { font-size: .67rem; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: var(--fg-dc2626, #DC2626); margin-bottom: .35rem; display: flex; align-items: center; gap: .4rem; }
        .sad-dot { width: 6px; height: 6px; background: #EF4444; border-radius: 50%; animation: sadpulse 2s ease-in-out infinite; }
        @keyframes sadpulse { 0%,100%{opacity:1} 50%{opacity:.3} }
        .sad-title { font-family: 'Cormorant Garamond', serif; font-size: clamp(1.5rem, 3vw, 2rem); font-weight: 700; color: var(--fg-111827, #111827); letter-spacing: -.02em; line-height: 1.15; margin: 0; }
        .sad-title span { background: linear-gradient(135deg,#991B1B,#EF4444); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; }

        .sad-new-btn { height: 40px; padding: 0 1.2rem; border-radius: 11px; background: linear-gradient(135deg,#991B1B,#DC2626); border: none; color: white; cursor: pointer; font-family: 'DM Sans', sans-serif; font-size: .8rem; font-weight: 800; display: flex; align-items: center; gap: .4rem; box-shadow: 0 4px 14px rgba(220,38,38,.32); transition: all .18s; text-decoration: none; white-space: nowrap; flex-shrink: 0; }
        .sad-new-btn:hover { transform: translateY(-1px); box-shadow: 0 6px 20px rgba(220,38,38,.42); }

        /* ── Stats sur UNE SEULE ligne (4 cartes) ── */
        .sad-stats {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 0.7rem; margin-bottom: 1.4rem;
          opacity: 0; transform: translateY(10px); animation: sadin .5s .08s cubic-bezier(.22,1,.36,1) forwards;
        }
        .sad-stat { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; background: rgb(var(--bgc-253-253-255, 253 253 255) / .93); border-radius: 14px; border: 1px solid rgba(220,38,38,.09); border-top: 3px solid; box-shadow: 0 2px 8px rgba(220,38,38,.04); padding: .8rem .5rem; }
        .sad-stat-val { font-family: 'Cormorant Garamond', serif; font-size: 1.7rem; font-weight: 700; line-height: 1; margin-bottom: .3rem; }
        .sad-stat-lbl { font-size: .65rem; font-weight: 800; color: var(--fg-6b7280, #6B7280); text-transform: uppercase; letter-spacing: .05em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }

        .sad-panel { background: rgb(var(--bgc-253-253-255, 253 253 255) / .94); backdrop-filter: blur(14px); border-radius: 22px; border: 1px solid rgba(220,38,38,.09); box-shadow: 0 2px 18px rgba(220,38,38,.06), 0 0 0 1px rgba(255,255,255,.9) inset; overflow: hidden; opacity: 0; transform: translateY(10px); animation: sadin .5s .13s cubic-bezier(.22,1,.36,1) forwards; }
        .sad-panel-head { padding: 1rem 1.4rem; border-bottom: 1px solid rgba(220,38,38,.07); display: flex; align-items: center; justify-content: space-between; gap: .75rem; flex-wrap: wrap; }
        .sad-panel-titlerow { display: flex; align-items: center; gap: .55rem; }
        .sad-panel-ico { width: 28px; height: 28px; border-radius: 8px; background: linear-gradient(135deg,#991B1B,#DC2626); display: flex; align-items: center; justify-content: center; flex-shrink: 0; box-shadow: 0 2px 8px rgba(220,38,38,.3); }
        .sad-panel-title { font-size: .75rem; font-weight: 900; letter-spacing: .09em; text-transform: uppercase; color: var(--fg-1f2937, #1F2937); }
        .sad-count-chip { font-size: .68rem; font-weight: 900; padding: .2rem .6rem; border-radius: 99px; background: var(--bg-fef2f2, #FEF2F2); color: var(--fg-b91c1c, #B91C1C); border: 1px solid var(--bd-fecaca, #FECACA); }

        /* ── Toolbar (Recherche) sur UNE ligne ── */
        .sad-toolbar { padding: .9rem 1.4rem; border-bottom: 1px solid rgba(220,38,38,.07); width: 100%; box-sizing: border-box; }
        .sad-search-row { display: flex; align-items: center; gap: .65rem; width: 100%; flex-wrap: nowrap; }
        
        .sad-sw { position: relative; flex: 1 1 auto; min-width: 0; }
        .sad-si { position: absolute; left: .8rem; top: 50%; transform: translateY(-50%); color: var(--fg-9ca3af, #9CA3AF); pointer-events: none; }
        .sad-search { width: 100%; height: 42px; border-radius: 11px; border: 1px solid rgba(220,38,38,.15); background: var(--bgw-90, rgba(255,255,255,.9)); padding: 0 .9rem 0 2.4rem; font-family: 'DM Sans', sans-serif; font-size: .84rem; font-weight: 500; color: var(--fg-111827, #111827); outline: none; transition: border-color .2s, box-shadow .2s; box-sizing: border-box; }
        .sad-search:focus { border-color: rgba(220,38,38,.4); box-shadow: 0 0 0 3px rgba(220,38,38,.08); background: var(--bg-ffffff, white); }
        .sad-search::placeholder { color: rgba(107,114,128,.45); font-weight: 400; }
        
        .sad-search-btn { flex: 0 0 auto; height: 42px; padding: 0 1.2rem; border-radius: 11px; background: linear-gradient(135deg,#1D4ED8,#2563EB); border: none; color: white; cursor: pointer; font-family: 'DM Sans', sans-serif; font-size: .82rem; font-weight: 800; display: flex; align-items: center; gap: .4rem; box-shadow: 0 3px 10px rgba(37,99,235,.3); transition: all .18s; white-space: nowrap; }
        .sad-search-btn:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 5px 16px rgba(37,99,235,.4); }

        .sad-tw { overflow-x: auto; }
        .sad-table { width: 100%; border-collapse: collapse; min-width: 820px; }
        .sad-table thead tr { border-bottom: 2px solid rgba(220,38,38,.1); }
        .sad-table th { padding: .8rem 1.2rem; font-size: .65rem; font-weight: 900; letter-spacing: .11em; text-transform: uppercase; color: var(--fg-374151, #374151); background: rgb(var(--bgc-254-242-242, 254 242 242) / .35); text-align: left; white-space: nowrap; }
        .sad-table tbody tr { border-bottom: 1px solid rgba(220,38,38,.05); transition: background .15s; animation: sadin .4s cubic-bezier(.22,1,.36,1) both; cursor: pointer; }
        .sad-table tbody tr:last-child { border-bottom: none; }
        .sad-table tbody tr:hover { background: rgba(220,38,38,.04); }
        .sad-table td { padding: .9rem 1.2rem; font-size: .82rem; color: var(--fg-111827, #111827); vertical-align: middle; }
        .sad-name { font-weight: 800; font-size: .88rem; color: var(--fg-0f172a, #0F172A); }
        .sad-email { font-size: .72rem; color: var(--fg-6b7280, #6B7280); font-weight: 500; margin-top: 2px; }
        .sad-role { font-family: 'DM Mono', monospace; font-size: .72rem; font-weight: 700; color: var(--fg-2563eb, #2563EB); background: var(--bg-eff6ff, #EFF6FF); border: 1px solid var(--bd-bfdbfe, #BFDBFE); border-radius: 6px; padding: .15rem .45rem; }
        .sad-date { font-size: .75rem; font-weight: 700; color: var(--fg-6b7280, #6B7280); }
        
        .sad-mob { display: none; flex-direction: column; }
        @media (max-width: 760px) { .sad-tw { display: none; } .sad-mob { display: flex; } }
        .sad-mc { padding: 1rem 1.2rem; border-bottom: 1px solid rgba(220,38,38,.07); animation: sadin .4s cubic-bezier(.22,1,.36,1) both; cursor: pointer; }
        .sad-mc:last-child { border-bottom: none; }
        .sad-mc:active { background: rgba(220,38,38,.04); }
        .sad-mc-top { display: flex; align-items: flex-start; gap: .65rem; margin-bottom: .6rem; }
        .sad-mc-info { flex: 1; min-width: 0; }
        .sad-mc-row2 { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
        
        .sad-loader { display: flex; align-items: center; justify-content: center; padding: 3rem; gap: .75rem; color: var(--fg-6b7280, #6B7280); font-size: .84rem; font-weight: 700; }
        .sad-ring { width: 24px; height: 24px; border: 2.5px solid rgba(220,38,38,.12); border-top-color: #DC2626; border-radius: 50%; animation: sadspin .8s linear infinite; }
        .sad-error { display: flex; align-items: center; gap: .65rem; padding: .9rem 1.2rem; background: var(--bg-fef2f2, #FEF2F2); border: 1px solid var(--bd-fecaca, #FECACA); border-radius: 12px; color: var(--fg-b91c1c, #B91C1C); font-size: .82rem; font-weight: 800; margin: 1rem; }
        .sad-empty { display: flex; flex-direction: column; align-items: center; padding: 3rem 1rem; gap: .7rem; color: var(--fg-9ca3af, #9CA3AF); }
        .sad-empty p { font-size: .84rem; font-weight: 700; }

        /* ── RESPONSIVE MOBILE ── */
        @media (max-width: 640px) {
          .sad-header { align-items: center; margin-bottom: 1.25rem; }
          .sad-title { font-size: 1.4rem !important; }
          .sad-new-btn { height: 38px; padding: 0 0.85rem; font-size: 0.75rem; }
          
          /* 4 Stats sur la même ligne (compressées) */
          .sad-stats { gap: 0.4rem; }
          .sad-stat { padding: 0.6rem 0.2rem; border-radius: 10px; }
          .sad-stat-val { font-size: 1.2rem; }
          .sad-stat-lbl { font-size: 0.5rem; }
        }

        @media (max-width: 500px) {
          /* Toolbar sur une ligne */
          .sad-search-row { gap: 0.4rem; }
          .sad-search { height: 38px; font-size: 0.75rem; padding-left: 2rem; }
          .sad-si { left: 0.6rem; width: 14px; height: 14px; }
          .sad-search-btn { height: 38px; padding: 0 0.8rem; font-size: 0.75rem; }
          .btn-text { display: none; } /* On cache "Rechercher" pour que ça tienne */
        }

        @keyframes sadin { to { opacity: 1; transform: translateY(0); } }
        @keyframes sadspin { to { transform: rotate(360deg); } }
      `}</style>

      <div className="sad-wrap">
        
        {/* HEADER AVEC BOUTON */}
        <div className="sad-header">
          <div className="sad-header-text">
            <div className="sad-eyebrow"><div className="sad-dot" />Super Admin</div>
            <h1 className="sad-title">Administrateurs <span>d&apos;antenne</span></h1>
          </div>
          <Link href="/super-admin/admins/new" className="sad-new-btn">
            <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.8">
              <path strokeLinecap="round" d="M12 4v16m8-8H4" />
            </svg>
            <span className="btn-text-desktop">Nouvel admin</span>
          </Link>
        </div>

        {/* STATISTIQUES (4 CARTES SUR UNE LIGNE) */}
        <div className="sad-stats">
          {([
            { label: 'Total', value: total, color: 'var(--fg-374151, #374151)' },
            { label: 'Actifs', value: activeCount, color: '#059669' },
            { label: 'Suspendus', value: suspendedCount, color: '#DC2626' },
            { label: 'En attente', value: pendingCount, color: '#D97706' },
          ] as const).map((s) => (
            <div key={s.label} className="sad-stat" style={{ borderTopColor: s.color }} title={s.label}>
              <div className="sad-stat-val" style={{ color: s.color }}>{s.value}</div>
              <div className="sad-stat-lbl">{s.label}</div>
            </div>
          ))}
        </div>

        <div className="sad-panel">
          <div className="sad-panel-head">
            <div className="sad-panel-titlerow">
              <div className="sad-panel-ico">
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="white" strokeWidth="2.3">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                </svg>
              </div>
              <span className="sad-panel-title">Comptes d&eacute;l&eacute;gu&eacute;s</span>
              {items.length > 0 && <span className="sad-count-chip">{items.length}</span>}
            </div>
            {/* Le bouton "Nouvel admin" a été retiré d'ici pour aller dans le header */}
          </div>

          {/* TOOLBAR (RECHERCHE SUR UNE LIGNE) */}
          <div className="sad-toolbar">
            <div className="sad-search-row">
              <div className="sad-sw">
                <span className="sad-si">
                  <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <circle cx="11" cy="11" r="8" />
                    <path strokeLinecap="round" d="M21 21l-4.35-4.35" />
                  </svg>
                </span>
                <input
                  className="sad-search"
                  type="text"
                  placeholder="Recherche par nom, email…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void load(q)}
                />
              </div>
              <button className="sad-search-btn" disabled={loading} onClick={() => void load(q)}>
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5" style={{ display: 'none' }} className="icon-mobile-only">
                  <path strokeLinecap="round" d="M21 21l-4.35-4.35" />
                </svg>
                <span className="btn-text">Rechercher</span>
              </button>
            </div>
          </div>

          {error && (
            <div className="sad-error">
              {error}
            </div>
          )}

          {loading ? (
            <div className="sad-loader"><div className="sad-ring" />Chargement&#8230;</div>
          ) : !error && items.length === 0 ? (
            <div className="sad-empty">
              <p>Aucun administrateur trouv&eacute;</p>
            </div>
          ) : !error ? (
            <>
              <div className="sad-tw">
                <table className="sad-table">
                  <thead>
                    <tr>
                      <th>Administrateur</th>
                      <th>R&ocirc;le</th>
                      <th>Statut</th>
                      <th>Cr&eacute;&eacute; le</th>
                      <th style={{ textAlign: 'right' }}>Détails</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((u, i) => (
                      <tr 
                        key={u.id} 
                        style={{ animationDelay: `${i * 0.04}s` }}
                        onClick={() => router.push(`/super-admin/admins/${u.id}`)}
                      >
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '.65rem' }}>
                            <AvatarIcon firstName={u.firstName} lastName={u.lastName} />
                            <div>
                              <div className="sad-name">{fullName(u)}</div>
                              <div className="sad-email">{u.email}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="sad-role">ADMIN ANTENNE</span>
                        </td>
                        <td><StatusBadge status={u.status} /></td>
                        <td><span className="sad-date">{formatDate(u.createdAt)}</span></td>
                        <td style={{ textAlign: 'right' }}>
                          <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="var(--fg-9ca3af, #9CA3AF)" strokeWidth="2.5">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                          </svg>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="sad-mob">
                {items.map((u, i) => (
                  <div 
                    key={u.id} 
                    className="sad-mc" 
                    style={{ animationDelay: `${i * 0.04}s` }}
                    onClick={() => router.push(`/super-admin/admins/${u.id}`)}
                  >
                    <div className="sad-mc-top">
                      <AvatarIcon firstName={u.firstName} lastName={u.lastName} />
                      <div className="sad-mc-info">
                        <div className="sad-name">{fullName(u)}</div>
                        <div className="sad-email">{u.email}</div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '.4rem' }}>
                        <StatusBadge status={u.status} />
                        <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="var(--fg-9ca3af, #9CA3AF)" strokeWidth="2.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                        </svg>
                      </div>
                    </div>
                    <div className="sad-mc-row2">
                      <span className="sad-role">ADMIN ANTENNE</span>
                      <span className="sad-date" style={{ marginLeft: 'auto' }}>{formatDate(u.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}