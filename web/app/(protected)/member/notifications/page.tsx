// web/app/(protected)/member/notifications/page.tsx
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

import { useEffect, useState, useCallback } from 'react';
import { AppShell } from '../../../../components/layout/AppShell';
import { api } from '../../../../lib/api-client';
import { formatDate } from '../../../../lib/format';

type NotificationItem = {
  id: string;
  message: string;
  createdAt: string;
  isRead: boolean;
  type?: string | null;
  title?: string | null;
};

type Filter = 'all' | 'unread' | 'read';

function getTypeStyle(type?: string | null) {
  switch (type) {
    case 'CONTRIBUTION_VALIDATED':    return { emoji: '✅', color: 'var(--fg-059669, #059669)', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)' };
    case 'CONTRIBUTION_SUBMITTED':    return { emoji: '💰', color: 'var(--fg-d97706, #D97706)', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' };
    case 'CONTRIBUTION_REJECTED':     return { emoji: '❌', color: 'var(--fg-dc2626, #DC2626)', bg: 'var(--bg-fef2f2, #FEF2F2)', border: 'var(--bd-fecaca, #FECACA)' };
    case 'ACCOUNT_APPROVED':
    case 'ACCOUNT_ACTIVATED':         return { emoji: '🎉', color: 'var(--fg-059669, #059669)', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)' };
    case 'ACCOUNT_SUSPENDED':         return { emoji: '🚫', color: 'var(--fg-dc2626, #DC2626)', bg: 'var(--bg-fef2f2, #FEF2F2)', border: 'var(--bd-fecaca, #FECACA)' };
    case 'ACCOUNT_REJECTED':          return { emoji: '⛔', color: 'var(--fg-dc2626, #DC2626)', bg: 'var(--bg-fef2f2, #FEF2F2)', border: 'var(--bd-fecaca, #FECACA)' };
    case 'PROJECT_PROPOSAL_APPROVED': return { emoji: '🎯', color: 'var(--fg-7c3aed, #7C3AED)', bg: 'var(--bg-f5f3ff, #F5F3FF)', border: 'var(--bd-ddd6fe, #DDD6FE)' };
    case 'PROJECT_PROPOSAL_REJECTED': return { emoji: '🚫', color: 'var(--fg-dc2626, #DC2626)', bg: 'var(--bg-fef2f2, #FEF2F2)', border: 'var(--bd-fecaca, #FECACA)' };
    case 'PROJECT_PROPOSAL_SUBMITTED':return { emoji: '💡', color: 'var(--fg-2563eb, #2563EB)', bg: 'var(--bg-eff6ff, #EFF6FF)', border: 'var(--bd-bfdbfe, #BFDBFE)' };
    case 'NEWS_PUBLISHED':            return { emoji: '📢', color: 'var(--fg-059669, #059669)', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)' };
    case 'DOCUMENT_PUBLISHED':        return { emoji: '📄', color: 'var(--fg-2563eb, #2563EB)', bg: 'var(--bg-eff6ff, #EFF6FF)', border: 'var(--bd-bfdbfe, #BFDBFE)' };
    case 'PROJECT_CREATED':
    case 'PROJECT_UPDATED':           return { emoji: '🏗️', color: 'var(--fg-7c3aed, #7C3AED)', bg: 'var(--bg-f5f3ff, #F5F3FF)', border: 'var(--bd-ddd6fe, #DDD6FE)' };
    case 'SYSTEM_ALERT':              return { emoji: '⚠️', color: 'var(--fg-dc2626, #DC2626)', bg: 'var(--bg-fef2f2, #FEF2F2)', border: 'var(--bd-fecaca, #FECACA)' };
    default:                          return { emoji: '🔔', color: 'var(--fg-2563eb, #2563EB)', bg: 'var(--bg-eff6ff, #EFF6FF)', border: 'var(--bd-bfdbfe, #BFDBFE)' };
  }
}

function typeLabel(type?: string | null): string {
  const MAP: Record<string, string> = {
    CONTRIBUTION_VALIDATED:    'Cotisation validée',
    CONTRIBUTION_SUBMITTED:    'Cotisation soumise',
    CONTRIBUTION_REJECTED:     'Cotisation rejetée',
    ACCOUNT_APPROVED:          'Compte approuvé',
    ACCOUNT_ACTIVATED:         'Compte activé',
    ACCOUNT_SUSPENDED:         'Compte suspendu',
    ACCOUNT_REJECTED:          'Compte rejeté',
    PROJECT_PROPOSAL_APPROVED: 'Proposition approuvée',
    PROJECT_PROPOSAL_REJECTED: 'Proposition rejetée',
    PROJECT_PROPOSAL_SUBMITTED:'Proposition soumise',
    NEWS_PUBLISHED:            'Actualité publiée',
    DOCUMENT_PUBLISHED:        'Document publié',
    PROJECT_CREATED:           'Projet créé',
    PROJECT_UPDATED:           'Projet mis à jour',
    SYSTEM_ALERT:              'Alerte système',
  };
  if (!type) return 'Notification';
  return MAP[type] ?? type.replace(/_/g, ' ').toLowerCase().replace(/^\w/, c => c.toUpperCase());
}

export default function MemberNotificationsPage() {
  const [items,       setItems]       = useState<NotificationItem[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState<string | null>(null);
  const [filter,      setFilter]      = useState<Filter>('all');
  const [selected,    setSelected]    = useState<Set<string>>(new Set());
  const [busyIds,     setBusyIds]     = useState<Set<string>>(new Set());
  const [bulkBusy,    setBulkBusy]    = useState(false);
  const [selectMode,  setSelectMode]  = useState(false);
  const [toast,       setToast]       = useState<{ msg: string; ok: boolean } | null>(null);

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 2600);
  };

  const addBusy    = (id: string) => setBusyIds(p => new Set(p).add(id));
  const removeBusy = (id: string) => setBusyIds(p => { const s = new Set(p); s.delete(id); return s; });

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await api.listMyNotifications() as NotificationItem[] | { items: NotificationItem[] };
      setItems(Array.isArray(res) ? res : (res?.items ?? []));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { queueMicrotask(() => { void load(); }); }, [load]);

  const markRead = async (id: string) => {
    addBusy(id);
    try {
      await api.markNotificationRead(id);
      setItems(p => p.map(n => n.id === id ? { ...n, isRead: true } : n));
    } finally { removeBusy(id); }
  };

  const deleteOne = async (id: string) => {
    addBusy(id);
    try {
      await api.deleteNotification(id);
      setItems(p => p.filter(n => n.id !== id));
      setSelected(p => { const s = new Set(p); s.delete(id); return s; });
      showToast('Notification supprimée');
    } catch { showToast('Erreur suppression', false); }
    finally { removeBusy(id); }
  };

  const markAllRead = async () => {
    setBulkBusy(true);
    const unread = items.filter(n => !n.isRead);
    try {
      await Promise.all(unread.map(n => api.markNotificationRead(n.id)));
      setItems(p => p.map(n => ({ ...n, isRead: true })));
      showToast(`${unread.length} notification${unread.length > 1 ? 's' : ''} marquée${unread.length > 1 ? 's' : ''} lues`);
    } finally { setBulkBusy(false); }
  };

  const deleteSelected = async () => {
    if (!selected.size) return;
    setBulkBusy(true);
    const ids = Array.from(selected);
    try {
      await Promise.all(ids.map(id => api.deleteNotification(id)));
      const c = ids.length;
      setItems(p => p.filter(n => !selected.has(n.id)));
      setSelected(new Set()); setSelectMode(false);
      showToast(`${c} notification${c > 1 ? 's' : ''} supprimée${c > 1 ? 's' : ''}`);
    } catch { showToast('Erreur suppression', false); }
    finally { setBulkBusy(false); }
  };

  const deleteAll = async () => {
    if (!window.confirm('Supprimer toutes les notifications ?')) return;
    setBulkBusy(true);
    try {
      await Promise.all(items.map(n => api.deleteNotification(n.id)));
      setItems([]); setSelected(new Set()); setSelectMode(false);
      showToast('Toutes les notifications supprimées');
    } catch { showToast('Erreur suppression', false); }
    finally { setBulkBusy(false); }
  };

const toggleSel = (id: string) => setSelected(p => {
  const s = new Set(p);
  if (s.has(id)) { s.delete(id); } else { s.add(id); }
  return s;
});

  const displayed   = items.filter(n => filter === 'unread' ? !n.isRead : filter === 'read' ? n.isRead : true);
  const unreadCount = items.filter(n => !n.isRead).length;
  const allSel      = !!displayed.length && selected.size === displayed.length;

  const ICO_DEL = <svg width="11" height="11" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>;
  const ICO_CHK = <svg width="11" height="11" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>;
  const ICO_SEL = <svg width="11" height="11" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><rect x="3" y="3" width="4" height="4" rx="1" strokeLinecap="round"/><rect x="10" y="3" width="4" height="4" rx="1" strokeLinecap="round"/><rect x="3" y="10" width="4" height="4" rx="1" strokeLinecap="round"/><rect x="10" y="10" width="4" height="4" rx="1" strokeLinecap="round"/></svg>;
  const SPIN = (c: string) => <div style={{width:10,height:10,border:`2px solid ${c}33`,borderTopColor:c,borderRadius:'50%',animation:'nfspin .7s linear infinite'}}/>;

  return (
    <AppShell title="Notifications">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=DM+Sans:opsz,wght@9..40,400;500;600;700;800;900&family=DM+Mono:wght@500&display=swap');

        @keyframes nfin   {from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
        @keyframes nfspin {to{transform:rotate(360deg)}}
        @keyframes nfpop  {from{opacity:0;transform:scale(.6)}to{opacity:1;transform:scale(1)}}
        @keyframes nfpulse{0%,100%{opacity:1}50%{opacity:.3}}
        @keyframes nftoast{0%{opacity:0;transform:translateX(-50%) translateY(10px)} 12%,82%{opacity:1;transform:translateX(-50%) translateY(0)} 100%{opacity:0;transform:translateX(-50%) translateY(-6px)}}

        .nf-wrap{font-family:'DM Sans',sans-serif;padding:clamp(.85rem,3vw,1.5rem);max-width:700px;margin:0 auto;padding-bottom:6rem}

        .nf-header{margin-bottom:1.1rem;opacity:0;animation:nfin .4s .03s cubic-bezier(.22,1,.36,1) forwards}
        .nf-eyebrow{font-size:.59rem;font-weight:900;letter-spacing:.14em;text-transform:uppercase;color:var(--fg-059669, #059669);margin-bottom:.2rem;display:flex;align-items:center;gap:.32rem}
        .nf-eyedot{width:5px;height:5px;background:var(--bg-10b981, #10B981);border-radius:50%;animation:nfpulse 2s ease-in-out infinite}
        .nf-titlerow{display:flex;align-items:center;gap:.55rem;flex-wrap:wrap}
        .nf-title{font-family:'Cormorant Garamond',serif;font-size:clamp(1.45rem,4vw,1.8rem);font-weight:700;color:var(--fg-0f172a, #0F172A);letter-spacing:-.02em;margin:0;line-height:1.1}
        .nf-title span{color:var(--fg-059669, #059669)}
        .nf-pill{display:inline-flex;align-items:center;justify-content:center;min-width:21px;height:21px;padding:0 .42rem;background:#DC2626;color:white;border-radius:99px;font-size:.65rem;font-weight:900;animation:nfpop .3s cubic-bezier(.22,1,.36,1)}

        .nf-stats{display:flex;gap:.4rem;margin-bottom:1rem;flex-wrap:wrap;opacity:0;animation:nfin .4s .055s cubic-bezier(.22,1,.36,1) forwards}
        .nf-stat{background:var(--bg-ffffff, white);border:1px solid var(--bd-e2e8f0, #E2E8F0);border-radius:9px;padding:.35rem .65rem;display:flex;align-items:center;gap:.35rem;box-shadow:0 1px 2px rgba(0,0,0,.03)}
        .nf-sn{font-family:'DM Mono',monospace;font-size:.95rem;font-weight:700;line-height:1}
        .nf-sl{font-size:.56rem;font-weight:700;color:var(--fg-94a3b8, #94A3B8);text-transform:uppercase;letter-spacing:.05em}

        .nf-bar{display:flex;gap:.35rem;align-items:center;flex-wrap:wrap;margin-bottom:.8rem;opacity:0;animation:nfin .4s .08s cubic-bezier(.22,1,.36,1) forwards}
        .nf-tabs{display:flex;gap:.18rem;background:var(--bg-f1f5f9, #F1F5F9);padding:.18rem;border-radius:9px}
        .nf-tab{border:none;background:transparent;padding:.25rem .58rem;border-radius:7px;font-size:.68rem;font-weight:700;color:var(--fg-64748b, #64748B);cursor:pointer;transition:all .12s;white-space:nowrap}
        .nf-tab.on{background:var(--bg-ffffff, white);color:var(--fg-059669, #059669);box-shadow:0 1px 3px rgba(0,0,0,.08)}

        .nb{height:30px;padding:0 .68rem;border-radius:8px;border:1px solid;font-family:'DM Sans',sans-serif;font-size:.68rem;font-weight:700;cursor:pointer;display:flex;align-items:center;gap:.28rem;transition:all .12s;white-space:nowrap}
        .nb:disabled{opacity:.42;cursor:not-allowed}
        .ng{background:var(--bg-ecfdf5, #ECFDF5);color:var(--fg-059669, #059669);border-color:var(--bd-a7f3d0, #A7F3D0)}.ng:hover:not(:disabled){background:var(--bg-d1fae5, #D1FAE5);border-color:#059669}
        .nr{background:var(--bg-fef2f2, #FEF2F2);color:var(--fg-dc2626, #DC2626);border-color:var(--bd-fecaca, #FECACA)}.nr:hover:not(:disabled){background:var(--bg-fee2e2, #FEE2E2);border-color:#DC2626}
        .ns{background:var(--bg-f8fafc, #F8FAFC);color:var(--fg-475569, #475569);border-color:var(--bd-cbd5e1, #CBD5E1)}.ns:hover:not(:disabled){background:var(--bg-f1f5f9, #F1F5F9);border-color:#94A3B8}
        .na{background:var(--bg-fffbeb, #FFFBEB);color:var(--fg-d97706, #D97706);border-color:var(--bd-fde68a, #FDE68A)}.na:hover:not(:disabled){background:var(--bg-fef3c7, #FEF3C7);border-color:#D97706}
        .nf-sc{font-size:.68rem;font-weight:700;color:var(--fg-7c3aed, #7C3AED);background:var(--bg-f5f3ff, #F5F3FF);border:1px solid var(--bd-ddd6fe, #DDD6FE);border-radius:99px;padding:.16rem .55rem;white-space:nowrap}

        .nf-panel{background:var(--bg-ffffff, white);border-radius:16px;border:1px solid var(--bd-e2e8f0, #E2E8F0);box-shadow:0 2px 8px rgba(0,0,0,.04);overflow:hidden;opacity:0;animation:nfin .4s .11s cubic-bezier(.22,1,.36,1) forwards}

        .nf-selbar{display:flex;align-items:center;gap:.6rem;padding:.55rem 1rem;background:var(--bg-f8fafc, #F8FAFC);border-bottom:1px solid var(--bd-e2e8f0, #E2E8F0)}
        .nf-chk{width:15px;height:15px;accent-color:#059669;cursor:pointer}

        .nf-item{display:flex;align-items:center;gap:.7rem;padding:.75rem 1rem;border-bottom:1px solid var(--bd-f1f5f9, #F1F5F9);transition:background .1s;position:relative}
        .nf-item:last-child{border-bottom:none}
        .nf-item.unread{background:var(--bg-f0fdf9, #F0FDF9)}
        .nf-item.unread:hover{background:var(--bg-ecfdf5, #ECFDF5)}
        .nf-item.read:hover{background:var(--bg-f8fafc, #F8FAFC)}
        .nf-item.sel{background:var(--bg-f5f3ff, #F5F3FF)!important}
        .nf-item.sm{cursor:pointer}

        .nf-leftbar{position:absolute;left:0;top:18%;bottom:18%;width:3px;border-radius:0 3px 3px 0;background:linear-gradient(180deg,#10B981,#059669)}

        .nf-ico{width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:1rem;flex-shrink:0;border:1px solid}

        .nf-ct{flex:1;min-width:0}
        .nf-msg{font-size:.82rem;color:var(--fg-1e293b, #1E293B);line-height:1.35;font-weight:500;margin:0 0 .22rem;word-break:break-word}
        .nf-item.read .nf-msg{color:var(--fg-64748b, #64748B);font-weight:400}
        .nf-meta{display:flex;align-items:center;gap:.38rem;flex-wrap:wrap}
        .nf-tag{font-size:.57rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;padding:.1rem .38rem;border-radius:99px;border:1px solid}
        .nf-date{font-size:.61rem;color:var(--fg-94a3b8, #94A3B8);font-weight:500}

        .nf-acts{display:flex;gap:.22rem;align-items:center;flex-shrink:0;opacity:0;transition:opacity .12s}
        .nf-item:hover .nf-acts{opacity:1}
        @media(max-width:600px){.nf-acts{opacity:1}}
        .nib{width:27px;height:27px;border-radius:7px;border:1px solid;background:var(--bg-ffffff, white);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all .12s}
        .nib:disabled{opacity:.35;cursor:not-allowed}
        .nib.rd{color:var(--fg-059669, #059669);border-color:var(--bd-a7f3d0, #A7F3D0)}.nib.rd:hover{background:var(--bg-ecfdf5, #ECFDF5)}
        .nib.dl{color:var(--fg-dc2626, #DC2626);border-color:var(--bd-fecaca, #FECACA)}.nib.dl:hover{background:var(--bg-fef2f2, #FEF2F2)}

        .nf-load{display:flex;align-items:center;justify-content:center;padding:2.5rem;gap:.5rem;color:var(--fg-64748b, #64748B);font-size:.8rem}
        .nf-ring{width:19px;height:19px;border:2px solid var(--bd-e2e8f0, #E2E8F0);border-top-color:#059669;border-radius:50%;animation:nfspin .8s linear infinite}
        .nf-empty{display:flex;flex-direction:column;align-items:center;padding:3.5rem 1.5rem;gap:.5rem}
        .nf-empty-e{font-size:1.9rem}
        .nf-empty-t{font-size:.85rem;font-weight:700;color:var(--fg-374151, #374151);margin:0}
        .nf-empty-s{font-size:.72rem;color:var(--fg-94a3b8, #94A3B8);margin:0;text-align:center}
        .nf-err{background:var(--bg-fef2f2, #FEF2F2);border:1px solid var(--bd-fecaca, #FECACA);border-radius:10px;padding:.7rem .9rem;color:var(--fg-b91c1c, #B91C1C);font-size:.76rem;font-weight:600;display:flex;align-items:center;gap:.42rem;margin-bottom:.8rem}

        .nf-toast{position:fixed;bottom:5.5rem;left:50%;transform:translateX(-50%);border-radius:99px;padding:.52rem 1.1rem;font-size:.74rem;font-weight:700;white-space:nowrap;z-index:9999;box-shadow:0 6px 20px rgba(0,0,0,.2);animation:nftoast 2.6s ease forwards;pointer-events:none;color:white}

        @media(max-width:480px){
          .nf-sl{display:none}
          .nf-title{font-size:1.35rem}
        }
      `}</style>

      <div className="nf-wrap">

        {/* ── Header ── */}
        <div className="nf-header">
          <div className="nf-eyebrow"><div className="nf-eyedot"/>Espace membre</div>
          <div className="nf-titlerow">
            <h1 className="nf-title">Mes <span>notifications</span></h1>
            {unreadCount > 0 && <span className="nf-pill">{unreadCount}</span>}
          </div>
        </div>

        {/* ── Stats ── */}
        <div className="nf-stats">
          {[
            {n: items.length,                     l: 'Total',    c: '#0F172A'},
            {n: unreadCount,                      l: 'Non lues', c: '#DC2626'},
            {n: items.filter(x=>x.isRead).length, l: 'Lues',     c: '#059669'},
          ].map(s=>(
            <div key={s.l} className="nf-stat">
              <span className="nf-sn" style={{color:s.c}}>{s.n}</span>
              <span className="nf-sl">{s.l}</span>
            </div>
          ))}
        </div>

        {/* ── Barre d'outils ── */}
        <div className="nf-bar">
          <div className="nf-tabs">
            {(['all','unread','read'] as Filter[]).map(f=>(
              <button key={f} className={`nf-tab${filter===f?' on':''}`} onClick={()=>setFilter(f)}>
                {f==='all'?'Toutes':f==='unread'?'Non lues':'Lues'}
              </button>
            ))}
          </div>

          <div style={{display:'flex',gap:'.3rem',flexWrap:'wrap',marginLeft:'auto'}}>
            {selectMode && selected.size>0 && (
              <>
                <span className="nf-sc">{selected.size} sél.</span>
                <button className="nb nr" disabled={bulkBusy} onClick={()=>{ void deleteSelected(); }}>{ICO_DEL} Supprimer</button>
              </>
            )}
            {unreadCount>0 && (
              <button className="nb ng" disabled={bulkBusy} onClick={()=>{ void markAllRead(); }}>{ICO_CHK} Tout lire</button>
            )}
            <button className={`nb ${selectMode?'na':'ns'}`} onClick={()=>{setSelectMode(v=>!v);setSelected(new Set())}}>
              {ICO_SEL} {selectMode?'Annuler':'Sélectionner'}
            </button>
            {items.length>0 && (
              <button className="nb nr" disabled={bulkBusy} onClick={()=>{ void deleteAll(); }}>{ICO_DEL} Tout supprimer</button>
            )}
          </div>
        </div>

        {error && (
          <div className="nf-err">
            <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><path strokeLinecap="round" d="M12 8v4m0 4h.01"/></svg>
            {error}
          </div>
        )}

        {/* ── Panel ── */}
        <div className="nf-panel">

          {selectMode && displayed.length>0 && (
            <div className="nf-selbar">
              <input type="checkbox" className="nf-chk" checked={allSel}
                onChange={()=>allSel?setSelected(new Set()):setSelected(new Set(displayed.map(n=>n.id)))}/>
              <span style={{fontSize:'.67rem',fontWeight:700,color:'var(--fg-475569, #475569)'}}>
                {allSel?'Tout désélectionner':`Tout sélectionner (${displayed.length})`}
              </span>
            </div>
          )}

          {loading ? (
            <div className="nf-load"><div className="nf-ring"/>Chargement…</div>
          ) : displayed.length===0 ? (
            <div className="nf-empty">
              <span className="nf-empty-e">🔕</span>
              <p className="nf-empty-t">
                {filter==='unread'?'Aucune notification non lue':filter==='read'?'Aucune notification lue':'Aucune notification'}
              </p>
              <p className="nf-empty-s">Vous êtes à jour.</p>
            </div>
          ) : displayed.map((n,i) => {
            const ts   = getTypeStyle(n.type);
            const isSel= selected.has(n.id);
            const busy = busyIds.has(n.id);
            return (
              <div
                key={n.id}
                className={`nf-item${n.isRead?' read':' unread'}${isSel?' sel':''}${selectMode?' sm':''}`}
                style={{animationDelay:`${i*.022}s`}}
                onClick={selectMode?()=>toggleSel(n.id):undefined}
              >
                {!n.isRead && <div className="nf-leftbar"/>}

                {selectMode && (
                  <input type="checkbox" className="nf-chk" checked={isSel}
                    onChange={()=>toggleSel(n.id)}
                    onClick={e=>e.stopPropagation()}/>
                )}

                <div className="nf-ico" style={{background:ts.bg,borderColor:ts.border}}>
                  {ts.emoji}
                </div>

                <div className="nf-ct">
                  <p className="nf-msg">{n.message}</p>
                  <div className="nf-meta">
                    <span className="nf-tag" style={{color:ts.color,background:ts.bg,borderColor:ts.border}}>
                      {typeLabel(n.type)}
                    </span>
                    <span className="nf-date">{formatDate(n.createdAt)}</span>
                  </div>
                </div>

                {!selectMode && (
                  <div className="nf-acts">
                    {!n.isRead && (
                      <button className="nib rd" disabled={busy}
                        onClick={e=>{ e.stopPropagation(); void markRead(n.id); }}
                        title="Marquer comme lue">
                        {busy ? SPIN('#059669') : <svg width="11" height="11" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" d="M5 13l4 4L19 7"/></svg>}
                      </button>
                    )}
                    <button className="nib dl" disabled={busy}
                      onClick={e=>{ e.stopPropagation(); void deleteOne(n.id); }}
                      title="Supprimer">
                      {busy ? SPIN('#DC2626') : <svg width="11" height="11" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {toast && (
        <div className="nf-toast" style={{background: toast.ok ? '#0F172A' : '#7F1D1D'}}>
          {toast.ok ? '✓ ' : '✕ '}{toast.msg}
        </div>
      )}
    </AppShell>
  );
}