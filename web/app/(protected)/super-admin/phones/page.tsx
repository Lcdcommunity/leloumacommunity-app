//web/app/(protected)/super-admin/phones/page.tsx
//
// v1.0 — 🆕 Numéros de téléphone : ajout des indicatifs aux anciens numéros (aperçu puis application) et numéros
//   présents sur plusieurs comptes.
//
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '../../../../components/layout/AppShell';
import { phonesApi, type PhoneAccount, type PhoneAudit } from '../../../../lib/phones-api';

const ROLE: Record<PhoneAccount['role'], string> = {
  SYSTEM_ADMIN: 'Plateforme',
  SUPER_ADMIN: 'Super admin',
  ANTENNA_ADMIN: 'Admin d’antenne',
  MEMBER: 'Membre',
};

function accountLink(account: PhoneAccount): string {
  if (account.role === 'SUPER_ADMIN') return '/super-admin/profile';
  if (account.role === 'ANTENNA_ADMIN') return `/super-admin/admins/${account.id}`;
  return '/super-admin/members';
}

export default function PhonesPage() {
  const [audit, setAudit] = useState<PhoneAudit | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let alive = true;
    phonesApi.report()
      .then((r) => { if (alive) setAudit(r); })
      .catch((e: unknown) => { if (alive) setMessage({ text: e instanceof Error ? e.message : 'Chargement impossible', ok: false }); });
    return () => { alive = false; };
  }, [round]);

  async function apply() {
    setBusy(true);
    setMessage(null);
    try {
      const { updated } = await phonesApi.format();
      setMessage({ text: `${updated} numéro(s) mis au format international.`, ok: true });
      setRound((n) => n + 1);
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : 'Échec de la mise au format', ok: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="Numéros de téléphone">
      <style>{CSS}</style>
      <div className="ph-wrap">
        {message && <p role="status" className={`ph-msg ${message.ok ? 'ok' : 'err'}`}>{message.text}</p>}
        {!audit && !message && <p className="ph-empty">Analyse des numéros…</p>}

        {audit && (
          <>
            <div className="ph-stats">
              <div className="ph-card ph-stat"><strong>{audit.total}</strong><span>numéros</span></div>
              <div className="ph-card ph-stat"><strong>{audit.toFormat.length}</strong><span>sans format</span></div>
              <div className="ph-card ph-stat"><strong>{audit.duplicates.length}</strong><span>partagés</span></div>
            </div>

            <section className="ph-card">
              <h2>Numéros partagés</h2>
              {audit.duplicates.length === 0 ? (
                <p className="ph-empty">Aucun : chaque compte a son propre numéro.</p>
              ) : (
                <>
                  <p>Changez ou effacez le numéro sur tous les comptes sauf un.</p>
                  <div className="ph-grid">
                    {audit.duplicates.map((group) => (
                      <article key={group.phone} className="ph-item ph-warn">
                        <b>{group.phone}</b>
                        {group.accounts.map((a) => (
                          <Link key={a.id} href={accountLink(a)} className="ph-person">
                            <span>{a.name}</span>
                            <small>{ROLE[a.role]}{a.email ? ` · ${a.email}` : ''}</small>
                          </Link>
                        ))}
                      </article>
                    ))}
                  </div>
                </>
              )}
            </section>

            <section className="ph-card">
              <h2>Ajouter l’indicatif</h2>
              {audit.toFormat.length === 0 ? (
                <p className="ph-empty">Tous les numéros sont au format international.</p>
              ) : (
                <>
                  <p>Vérifiez l’aperçu avant d’appliquer. Les numéros partagés ne sont pas modifiés.</p>
                  <div className="ph-grid">
                    {audit.toFormat.map((row) => (
                      <article key={row.id} className="ph-item">
                        <span>{row.name}</span>
                        <small>{row.before}</small>
                        <b>{row.after}</b>
                      </article>
                    ))}
                  </div>
                  <button type="button" className="ph-btn" onClick={() => void apply()} disabled={busy}>
                    {busy ? 'Application…' : `Ajouter l’indicatif (${audit.toFormat.length})`}
                  </button>
                </>
              )}
            </section>

            {audit.unknown.length > 0 && (
              <section className="ph-card">
                <h2>Indicatif introuvable</h2>
                <p>Renseignez le pays de ces comptes, ou corrigez le numéro.</p>
                <div className="ph-grid">
                  {audit.unknown.map((row) => (
                    <Link key={row.id} href={accountLink(row)} className="ph-item">
                      <span>{row.name}</span>
                      <b>{row.phone}</b>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}

const CSS = `
.ph-wrap{max-width:960px;margin:0 auto;padding:clamp(.85rem,3vw,2rem);display:flex;flex-direction:column;gap:1rem}
.ph-card{background:var(--bg-ffffff,#fff);border:1px solid rgba(220,38,38,.1);border-radius:20px;box-shadow:0 6px 22px rgba(220,38,38,.07);padding:1.1rem;animation:ph-in .45s cubic-bezier(.22,1,.36,1) both}
.ph-card h2{margin:0 0 .35rem;font-size:1.05rem;color:var(--fg-991b1b,#991B1B)}
.ph-card p{margin:0 0 .8rem;font-size:.82rem;color:var(--fg-64748b,#64748B)}
.ph-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.6rem}
.ph-stat{text-align:center;padding:.8rem .4rem}
.ph-stat strong{display:block;font-size:1.4rem;color:var(--fg-991b1b,#991B1B)}
.ph-stat span{font-size:.72rem;color:var(--fg-64748b,#64748B)}
.ph-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr));gap:.7rem}
.ph-item{display:flex;flex-direction:column;gap:.25rem;padding:.8rem;border-radius:14px;border:1px solid rgba(148,163,184,.28);color:var(--fg-111827,#111827);font-size:.85rem;text-decoration:none;overflow-wrap:anywhere;transition:transform .2s,box-shadow .2s}
.ph-item:hover{transform:translateY(-2px);box-shadow:0 10px 22px rgba(0,0,0,.08)}
.ph-item small{color:var(--fg-64748b,#64748B);font-size:.74rem}
.ph-warn{border-color:var(--bd-fed7aa,#FED7AA);background:var(--bg-fff7ed,#FFF7ED)}
.ph-person{display:flex;flex-direction:column;padding:.45rem 0;border-top:1px solid rgba(148,163,184,.25);color:inherit;text-decoration:none;min-height:40px}
.ph-btn{margin-top:1rem;width:100%;min-height:48px;border:0;border-radius:14px;background:linear-gradient(135deg,#991B1B,#DC2626);color:#fff;font-weight:700;font-size:.88rem;cursor:pointer}
.ph-btn:disabled{opacity:.6;cursor:not-allowed}
.ph-empty{margin:0;font-size:.85rem;color:var(--fg-64748b,#64748B)}
.ph-msg{margin:0;padding:.8rem 1rem;border-radius:14px;font-weight:700;font-size:.84rem;border:1px solid}
.ph-msg.ok{background:var(--bg-ecfdf5,#ECFDF5);color:var(--fg-065f46,#065F46);border-color:var(--bd-a7f3d0,#A7F3D0)}
.ph-msg.err{background:var(--bg-fef2f2,#FEF2F2);color:var(--fg-b91c1c,#B91C1C);border-color:var(--bd-fecaca,#FECACA)}
@keyframes ph-in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.ph-card{animation:none}}
`;
