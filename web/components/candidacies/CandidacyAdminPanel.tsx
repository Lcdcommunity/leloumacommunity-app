// web/components/candidacies/CandidacyAdminPanel.tsx
//
// v1.0 — 🆕 Bas de la carte d'un scrutin (super admin) : bouton « Candidatures des membres » avec date limite,
//   validation / refus des candidatures, liste électorale, annonce des résultats.
//
'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Election } from '../../types/election';
import {
  AdminCandidacy,
  AnnouncementPreview,
  ElectoralList,
  candidaciesApi,
  errorText,
  frDate,
  frDateToEndOfDayIso,
  maskFrDate,
} from '../../lib/candidacies-api';
import { Sheet } from './Sheet';

type Panel = 'list' | 'electors' | 'announce' | null;

export function CandidacyAdminPanel({
  election,
  onChanged,
  notify,
}: {
  election: Election;
  onChanged: () => void | Promise<void>;
  notify: (message: string, type: 'success' | 'error') => void;
}) {
  const { id, status } = election;
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [date, setDate] = useState('');
  const [rows, setRows] = useState<AdminCandidacy[]>([]);
  const [rejecting, setRejecting] = useState<{ id: string; reason: string } | null>(null);
  const [electors, setElectors] = useState<ElectoralList | null>(null);
  const [preview, setPreview] = useState<AnnouncementPreview | null>(null);
  const [ties, setTies] = useState<Record<string, string>>({});

  const draft = status === 'DRAFT';
  const open =
    draft && !!election.candidaciesOpen && !!election.candidaciesEndAt && new Date(election.candidaciesEndAt) > new Date();
  const pending = rows.filter((r) => r.status === 'PENDING').length;

  const loadRows = useCallback(
    () =>
      candidaciesApi
        .list(id)
        .then(setRows)
        .catch(() => undefined),
    [id],
  );

  useEffect(() => {
    if (draft) void loadRows();
  }, [draft, loadRows]);

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    try {
      await action();
      notify(success, 'success');
      await Promise.all([draft ? loadRows() : undefined, onChanged()]);
      return true;
    } catch (e) {
      notify(errorText(e), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const toggle = () => {
    if (open) {
      void run(() => candidaciesApi.setOpen(id, false), 'Candidatures fermées : le lien est masqué aux membres.');
      return;
    }
    setAsking((v) => !v);
  };

  const confirmOpen = async () => {
    const iso = frDateToEndOfDayIso(date);
    if (!iso) return notify('Saisissez une date valide (JJ/MM/AAAA).', 'error');
    if (await run(() => candidaciesApi.setOpen(id, true, iso), 'Candidatures ouvertes, les membres sont prévenus.')) {
      setAsking(false);
    }
  };

  const show = (next: Panel) => {
    setPanel(next);
    if (next === 'list') void loadRows();
    if (next === 'electors') {
      setElectors(null);
      candidaciesApi.electoralList(id).then(setElectors).catch((e) => notify(errorText(e), 'error'));
    }
    if (next === 'announce') {
      setPreview(null);
      setTies({});
      candidaciesApi.preview(id).then(setPreview).catch((e) => notify(errorText(e), 'error'));
    }
  };

  const announce = async () => {
    if (await run(() => candidaciesApi.announce(id, ties), '🎉 Résultats annoncés à tous les membres.')) setPanel(null);
  };

  return (
    <div className="cda">
      <style>{CSS}</style>

      {draft && (
        <div className={`cda-toggle ${open ? 'on' : ''}`}>
          <div className="cda-row">
            <div>
              <strong>Candidatures des membres</strong>
              <span>{open ? `Ouvertes jusqu'au ${frDate(election.candidaciesEndAt!)}` : 'Fermées : lien masqué'}</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={open}
              aria-label="Candidatures des membres"
              className="cda-switch"
              disabled={busy}
              onClick={toggle}
            >
              <i />
            </button>
          </div>
          {asking && !open && (
            <div className="cda-date">
              <label htmlFor={`cda-${id}`}>Date limite des candidatures</label>
              <div>
                <input
                  id={`cda-${id}`}
                  inputMode="numeric"
                  placeholder="JJ/MM/AAAA"
                  value={date}
                  onChange={(e) => setDate(maskFrDate(e.target.value))}
                />
                <button type="button" className="cda-btn main" disabled={busy || date.length !== 10} onClick={() => void confirmOpen()}>
                  Ouvrir
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="cda-actions">
        {draft && (
          <button type="button" className="cda-btn" onClick={() => show('list')}>
            🙋 Candidatures {pending > 0 && <em>{pending}</em>}
          </button>
        )}
        {(status === 'CLOSED' || status === 'ARCHIVED') && !election.resultsAnnouncedAt && (
          <button type="button" className="cda-btn main" onClick={() => show('announce')}>📣 Annoncer les résultats</button>
        )}
        <button type="button" className="cda-btn" onClick={() => show('electors')}>📋 Liste électorale</button>
      </div>
      {election.resultsAnnouncedAt && <p className="cda-done">📣 Résultats annoncés le {frDate(election.resultsAnnouncedAt)}</p>}

      {panel === 'list' && (
        <Sheet title="Candidatures" subtitle={election.title} onClose={() => setPanel(null)}>
          {rows.length === 0 && <p className="cda-empty">Aucune candidature pour le moment.</p>}
          {rows.map((r) => (
            <article key={r.id} className="cda-card">
              <div className="cda-who">
                {r.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.photoUrl} alt="" />
                ) : (
                  <span className="cda-initial">{r.name.charAt(0)}</span>
                )}
                <div>
                  <strong>{r.name}</strong>
                  <span>{r.positionTitle}</span>
                </div>
                <b className={`cda-badge ${r.status}`}>
                  {r.status === 'PENDING' ? 'À valider' : r.status === 'APPROVED' ? 'Validée' : 'Refusée'}
                </b>
              </div>
              <p className={r.upToDate ? 'cda-ok' : 'cda-ko'}>
                {r.upToDate ? '✓ À jour de cotisation' : `⚠ ${r.lateMonths} mois de retard`}
              </p>
              {r.motivation && <p className="cda-motivation">{r.motivation}</p>}
              {r.rejectionReason && <p className="cda-motivation">Motif : {r.rejectionReason}</p>}

              {rejecting?.id === r.id ? (
                <div className="cda-reject">
                  <textarea
                    rows={2}
                    maxLength={500}
                    placeholder="Motif (facultatif, envoyé au membre)"
                    value={rejecting.reason}
                    onChange={(e) => setRejecting({ id: r.id, reason: e.target.value })}
                  />
                  <div className="cda-actions">
                    <button type="button" className="cda-btn" onClick={() => setRejecting(null)}>Annuler</button>
                    <button
                      type="button"
                      className="cda-btn danger"
                      disabled={busy}
                      onClick={async () => {
                        if (await run(() => candidaciesApi.reject(r.id, rejecting.reason), 'Candidature refusée.')) setRejecting(null);
                      }}
                    >
                      Confirmer le refus
                    </button>
                  </div>
                </div>
              ) : (
                <div className="cda-actions">
                  {r.status !== 'REJECTED' && (
                    <button type="button" className="cda-btn" disabled={busy} onClick={() => setRejecting({ id: r.id, reason: '' })}>
                      Refuser
                    </button>
                  )}
                  {r.status !== 'APPROVED' && (
                    <button
                      type="button"
                      className="cda-btn ok"
                      disabled={busy || !r.upToDate}
                      onClick={() => void run(() => candidaciesApi.approve(r.id), 'Candidature validée, le membre est prévenu.')}
                    >
                      ✓ Valider
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </Sheet>
      )}

      {panel === 'electors' && (
        <Sheet title="Liste électorale" subtitle={election.title} onClose={() => setPanel(null)}>
          {!electors ? (
            <p className="cda-empty">Chargement…</p>
          ) : (
            <>
              <p className="cda-summary">
                <b>{electors.registered}</b> inscrit(s) sur {electors.total} membre(s) actif(s)
                <span>
                  {electors.maxLateMonths === null
                    ? 'Aucune condition de cotisation sur ce scrutin.'
                    : electors.maxLateMonths === 0
                      ? 'Inscription d’office des membres à jour de cotisation.'
                      : `Retard toléré : ${electors.maxLateMonths} mois.`}
                </span>
              </p>
              {electors.members.map((m, i) => (
                <div key={i} className="cda-elector">
                  <div>
                    <strong>{m.name}</strong>
                    <span>{m.antenna ?? '—'}</span>
                  </div>
                  <b className={`cda-badge ${m.registered ? 'APPROVED' : 'REJECTED'}`}>
                    {m.registered ? 'Inscrit' : `${m.lateMonths} mois de retard`}
                  </b>
                </div>
              ))}
            </>
          )}
        </Sheet>
      )}

      {panel === 'announce' && (
        <Sheet title="Annoncer les résultats" subtitle={election.title} onClose={() => setPanel(null)}>
          {!preview ? (
            <p className="cda-empty">Chargement…</p>
          ) : (
            <>
              {preview.positions.map((p) => (
                <article key={p.positionId} className="cda-card">
                  <span className="cda-pos">{p.title}</span>
                  {p.leaders.length === 0 && <strong>Aucune voix : poste non pourvu</strong>}
                  {p.leaders.length === 1 && <strong>🏆 {p.leaders[0].name} · {p.leaders[0].votes} voix</strong>}
                  {p.leaders.length > 1 && (
                    <label className="cda-tie">
                      Égalité ({p.leaders[0].votes} voix) : qui est élu ?
                      <select value={ties[p.positionId] ?? ''} onChange={(e) => setTies({ ...ties, [p.positionId]: e.target.value })}>
                        <option value="">Annoncer l’égalité</option>
                        {p.leaders.map((l) => (
                          <option key={l.candidateId} value={l.candidateId}>{l.name}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {p.quorumReached === false && <p className="cda-ko">⚠ Quorum non atteint</p>}
                </article>
              ))}
              <p className="cda-empty">
                L’annonce envoie les e-mails aux candidats et affiche le résultat sur l’accueil de tous les membres. Elle ne peut pas être annulée.
              </p>
              <button type="button" className="cda-btn main wide" disabled={busy} onClick={() => void announce()}>
                {busy ? 'Envoi…' : '🎉 Annoncer maintenant'}
              </button>
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}

const CSS = `
.cda{margin-top:.6rem;display:flex;flex-direction:column;gap:.5rem}
.cda-toggle{border:1px solid var(--bd-e2e8f0,#E2E8F0);border-radius:14px;padding:.65rem .75rem;background:var(--bg-ffffff,#fff);box-shadow:0 3px 10px rgba(15,23,42,.06);transition:border-color .2s}
.cda-toggle.on{border-color:#86EFAC}
.cda-row{display:flex;align-items:center;justify-content:space-between;gap:.75rem}
.cda-row strong{display:block;font-size:.82rem;color:var(--fg-0f172a,#0F172A)}
.cda-row span{display:block;font-size:.72rem;color:var(--fg-64748b,#64748B)}
.cda-switch{flex:0 0 46px;width:46px;height:27px;border-radius:99px;border:none;padding:3px;cursor:pointer;background:#CBD5E1;transition:background .2s}
.cda-switch i{display:block;width:21px;height:21px;border-radius:50%;background:#fff;box-shadow:0 2px 5px rgba(0,0,0,.25);transition:transform .2s}
.cda-switch[aria-checked="true"]{background:#16A34A}
.cda-switch[aria-checked="true"] i{transform:translateX(19px)}
.cda-date{margin-top:.6rem}
.cda-date label{display:block;font-size:.72rem;color:var(--fg-64748b,#64748B);margin-bottom:.3rem}
.cda-date>div{display:flex;gap:.5rem}
.cda-date input{flex:1;width:0;min-width:0;font:inherit;font-size:16px;min-height:40px;padding:0 .7rem;border-radius:11px;border:1.5px solid var(--bd-cbd5e1,#CBD5E1);background:transparent;color:inherit}
.cda-actions{display:flex;flex-wrap:wrap;gap:.5rem}
.cda-actions>.cda-btn{flex:1 1 130px}
.cda-btn{display:inline-flex;align-items:center;justify-content:center;gap:.35rem;min-height:40px;padding:0 .8rem;border-radius:12px;border:1px solid var(--bd-e2e8f0,#E2E8F0);background:var(--bg-ffffff,#fff);color:var(--fg-0f172a,#0F172A);font:inherit;font-size:.78rem;font-weight:700;cursor:pointer;box-shadow:0 3px 10px rgba(15,23,42,.06)}
.cda-btn:disabled{opacity:.5;cursor:not-allowed}
.cda-btn.main{background:#1D4ED8;border-color:#1D4ED8;color:#fff}
.cda-btn.ok{background:#059669;border-color:#059669;color:#fff}
.cda-btn.danger{background:#DC2626;border-color:#DC2626;color:#fff}
.cda-btn.wide{width:100%}
.cda-btn em{font-style:normal;background:#DC2626;color:#fff;border-radius:99px;min-width:19px;height:19px;padding:0 5px;display:inline-flex;align-items:center;justify-content:center;font-size:.68rem}
.cda-done{margin:0;font-size:.74rem;color:var(--fg-64748b,#64748B);text-align:center}
.cda-empty{font-size:.78rem;color:var(--fg-64748b,#64748B);line-height:1.5}
.cda-card{display:flex;flex-direction:column;gap:.5rem;border:1px solid var(--bd-e2e8f0,#E2E8F0);border-radius:16px;padding:.75rem;margin-bottom:.7rem;box-shadow:0 6px 18px rgba(15,23,42,.07)}
.cda-card p{margin:0;font-size:.76rem}
.cda-who{display:flex;align-items:center;gap:.6rem}
.cda-who img,.cda-initial{width:42px;height:42px;border-radius:50%;object-fit:cover;flex:0 0 42px}
.cda-initial{display:flex;align-items:center;justify-content:center;background:#DBEAFE;color:#1D4ED8;font-weight:800}
.cda-who>div{flex:1;min-width:0}
.cda-who strong,.cda-elector strong{display:block;font-size:.84rem}
.cda-who>div span,.cda-elector span{display:block;font-size:.72rem;color:var(--fg-64748b,#64748B)}
.cda-badge{font-size:.66rem;font-weight:800;border-radius:99px;padding:.22rem .55rem;white-space:nowrap;background:#FEF3C7;color:#92400E}
.cda-badge.APPROVED{background:#DCFCE7;color:#15803D}
.cda-badge.REJECTED{background:#FEE2E2;color:#B91C1C}
.cda-ok{color:#15803D}
.cda-ko{color:#B91C1C}
.cda-motivation{color:var(--fg-475569,#475569);white-space:pre-wrap;overflow-wrap:anywhere}
.cda-reject textarea,.cda-tie select{width:100%;font:inherit;font-size:16px;border-radius:11px;border:1.5px solid var(--bd-cbd5e1,#CBD5E1);background:transparent;color:inherit;padding:.5rem}
.cda-reject{display:flex;flex-direction:column;gap:.5rem}
.cda-summary{font-size:.86rem;margin:0 0 .8rem}
.cda-summary span{display:block;font-size:.74rem;color:var(--fg-64748b,#64748B)}
.cda-elector{display:flex;align-items:center;justify-content:space-between;gap:.6rem;border:1px solid var(--bd-e2e8f0,#E2E8F0);border-radius:13px;padding:.55rem .7rem;margin-bottom:.45rem}
.cda-pos{font-size:.68rem;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:var(--fg-64748b,#64748B)}
.cda-tie{display:flex;flex-direction:column;gap:.35rem;font-size:.78rem;font-weight:700}
`;
