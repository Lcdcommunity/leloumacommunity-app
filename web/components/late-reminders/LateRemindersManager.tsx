// web/components/late-reminders/LateRemindersManager.tsx
// v+ — 🔥 CORRIGÉ (30/12/2026) : Numéros de téléphone : champ commun (indicatif automatique).
//
// v1.1 — 🧪 AJOUT : bouton « Tester sur mon téléphone » (active les notifications de CET appareil si besoin, puis envoie la
//   relance telle que la recevra un membre) et explication quand un envoi n'a atteint aucun appareil.
//
// v1.0 — 🆕 NOUVEAU : « Relances de retard » du super admin.
//   1) RÉGLAGES de l'association : relance automatique chaque semaine (activable), notification push, bandeau d'accueil,
//      retard minimal, mode et numéro de paiement (ex. Orange Money), titre / message personnalisables, aperçu en direct.
//   2) ENVOI MANUEL à la demande : choisir les bénéficiaires en filtrant par antennes, nom / prénom, e-mail ou téléphone ;
//      option « ignorer ceux déjà relancés récemment » (évite les doublons) ; sélection au cas par cas ou tous les résultats.
//   Cartes ombrées uniquement (jamais de <table>), styles `lr-`, thème sombre via variables CSS, mobile d'abord.
//
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ensurePushSubscription } from '../../lib/push-client';
import {
  lateRemindersAdminApi,
  type LateAdminView,
  type LateCandidates,
  type LateSendResult,
  type LateSettings,
} from '../../lib/late-reminders-api';
import { PhoneInput } from '../phone/PhoneInput';

type Draft = Omit<LateSettings, never>;

function fill(tpl: string, v: Record<string, string>): string {
  return tpl.replace(/\{(association|prenom|mode|numero)\}/g, (_, k: string) => v[k] ?? '').replace(/\s+/g, ' ').trim();
}

function previewOf(d: Draft, association: string): { title: string; body: string } {
  const vars = { association, prenom: '', mode: d.paymentMethod, numero: d.paymentPhone };
  const title = fill(d.title || '{association} a besoin de vous !', vars);
  const body = d.message
    ? fill(d.message, vars)
    : d.paymentPhone
      ? `Régularisez votre situation par ${d.paymentMethod} au ${d.paymentPhone}. Des populations souffrent : donnons-nous la main pour les aider.`
      : 'Merci de régulariser votre situation de cotisation. Des populations souffrent : donnons-nous la main pour les aider.';
  return { title, body };
}

function sameSettings(a: Draft, b: Draft): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function fmtDate(iso: string | null): string {
  if (!iso) return 'jamais relancé';
  const d = new Date(iso);
  return `relancé le ${d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}`;
}

export function LateRemindersManager() {
  const [view, setView] = useState<LateAdminView | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // envoi manuel
  const [antennaIds, setAntennaIds] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [onlyNotReminded, setOnlyNotReminded] = useState(true);
  const [list, setList] = useState<LateCandidates | null>(null);
  const [listBusy, setListBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [custom, setCustom] = useState(false);
  const [cTitle, setCTitle] = useState('');
  const [cMessage, setCMessage] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<LateSendResult | null>(null);
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const reqId = useRef(0);

  const apply = useCallback((v: LateAdminView) => {
    setView(v);
    setDraft(v.settings);
  }, []);

  useEffect(() => {
    let off = false;
    void lateRemindersAdminApi
      .load()
      .then((v) => { if (!off) apply(v); })
      .catch((e: unknown) => { if (!off) setError(e instanceof Error ? e.message : 'Chargement impossible.'); });
    return () => { off = true; };
  }, [apply]);

  // liste des membres en retard (recherche différée)
  const antKey = antennaIds.join(',');
  useEffect(() => {
    const id = ++reqId.current;
    const t = window.setTimeout(() => {
      setListBusy(true);
      void lateRemindersAdminApi
        .candidates({ antennaIds, q })
        .then((r) => { if (id === reqId.current) { setList(r); setSelected((s) => s.filter((x) => r.items.some((i) => i.id === x))); } })
        .catch((e: unknown) => { if (id === reqId.current) setError(e instanceof Error ? e.message : 'Liste indisponible.'); })
        .finally(() => { if (id === reqId.current) setListBusy(false); });
    }, q ? 350 : 0);
    return () => window.clearTimeout(t);
    // antennaIds est représenté par antKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [antKey, q, result]);

  const flash = (m: string) => { setNotice(m); window.setTimeout(() => setNotice(null), 3200); };

  const save = () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    void lateRemindersAdminApi
      .saveSettings(draft)
      .then((v) => { apply(v); flash('Réglages enregistrés.'); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Enregistrement impossible.'))
      .finally(() => setSaving(false));
  };

  const runTest = () => {
    setTesting(true);
    setTestMsg(null);
    void ensurePushSubscription({ prompt: true })
      .then(async (st) => {
        if (st === 'denied') return 'Notifications refusées ou bloquées sur cet appareil : autorisez-les dans les réglages du navigateur, puis recommencez.';
        if (st === 'unsupported') return 'Cet appareil/navigateur ne gère pas les notifications push (sur iPhone : ajoutez d\'abord l\'appli à l\'écran d\'accueil).';
        if (st === 'no-key' || st === 'error') return 'Impossible d\'activer les notifications ici (clé VAPID ou service worker). Vérifiez VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY sur le serveur.';
        const r = await lateRemindersAdminApi.test();
        if (r.devices === 0) return 'Aucun appareil abonné sur votre compte.';
        return r.delivered > 0
          ? `✅ Notification envoyée sur ${r.delivered} appareil${r.delivered > 1 ? 's' : ''}. Fermez l'appli, elle doit apparaître ; touchez-la pour vérifier l'ouverture du site.`
          : '⚠️ Envoi refusé par le service push (abonnement expiré ou clés VAPID incohérentes). Réessayez depuis Paramètres > Notifications.';
      })
      .catch((e: unknown) => (e instanceof Error ? e.message : 'Test impossible.'))
      .then((m) => setTestMsg(m))
      .finally(() => setTesting(false));
  };

  const toggleAntenna = (id: string) => setAntennaIds((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  const toggleSel = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const send = () => {
    setSending(true);
    setError(null);
    void lateRemindersAdminApi
      .send({
        antennaIds,
        q,
        userIds: selected.length ? selected : undefined,
        onlyNotReminded,
        title: custom ? cTitle : undefined,
        message: custom ? cMessage : undefined,
      })
      .then((r) => { setResult(r); setConfirming(false); setSelected([]); })
      .catch((e: unknown) => { setConfirming(false); setError(e instanceof Error ? e.message : 'Envoi impossible.'); })
      .finally(() => setSending(false));
  };

  if (!view || !draft) {
    return (
      <div className="lr-wrap">
        <style>{CSS}</style>
        {error ? <div className="lr-err">{error}</div> : <div className="lr-skel" aria-hidden="true" />}
      </div>
    );
  }

  const dirty = !sameSettings(draft, view.settings);
  const prev = previewOf(draft, view.association.name);
  const items = list?.items ?? [];
  const targetCount = selected.length
    ? selected.length
    : onlyNotReminded
      ? Math.max(0, (list?.matching ?? 0) - (list?.stats.recentlyReminded ?? 0))
      : (list?.matching ?? 0);

  return (
    <div className="lr-wrap">
      <style>{CSS}</style>

      <div className="lr-hero">
        <div>
          <h2 className="lr-h">Relances des membres en retard</h2>
          <p className="lr-sub">
            Notification push chaque semaine tant que le membre n&apos;a pas régularisé, et message en tête de son accueil.
            Un clic sur la notification ouvre le site de votre association ; il se connecte et lit le message.
          </p>
        </div>
        <div className="lr-count"><b>{list?.total ?? '…'}</b><span>en retard</span></div>
      </div>

      {error && <div className="lr-err" role="alert">{error}</div>}
      {notice && <div className="lr-ok" role="status">{notice}</div>}
      {!view.pushConfigured && <div className="lr-warn">Les notifications push ne sont pas configurées sur le serveur (clés VAPID) : seuls la notification dans l&apos;application et le bandeau fonctionneront.</div>}

      {/* ───────── Réglages ───────── */}
      <section className="lr-card">
        <h3 className="lr-h3">⚙️ Réglages</h3>

        <Toggle label="Relance automatique chaque semaine" hint="Désactivée par défaut. Rien n'est envoyé tant que vous ne l'activez pas." on={draft.enabled} onChange={(v) => setDraft({ ...draft, enabled: v })} />
        <Toggle label="Notification push sur le téléphone" hint="Arrive en arrière-plan, même application fermée (le membre doit avoir accepté les notifications)." on={draft.push} onChange={(v) => setDraft({ ...draft, push: v })} />
        <Toggle label="Message en première ligne de l'accueil" hint="Visible tant que le membre est en retard, puis disparaît tout seul." on={draft.banner} onChange={(v) => setDraft({ ...draft, banner: v })} />

        <div className="lr-grid2">
          <div className="lr-field">
            <span className="lr-t">Fréquence de relance</span>
            <div className="lr-chips">
              {[3, 7, 14, 30].map((d) => (
                <button key={d} type="button" aria-pressed={draft.intervalDays === d} className={`lr-chip ${draft.intervalDays === d ? 'on' : ''}`} onClick={() => setDraft({ ...draft, intervalDays: d })}>
                  {d === 7 ? 'Chaque semaine' : `Tous les ${d} j`}
                </button>
              ))}
            </div>
          </div>
          <div className="lr-field">
            <span className="lr-t">Considéré en retard à partir de</span>
            <div className="lr-chips">
              {[1, 2, 3, 6].map((m) => (
                <button key={m} type="button" aria-pressed={draft.minLateMonths === m} className={`lr-chip ${draft.minLateMonths === m ? 'on' : ''}`} onClick={() => setDraft({ ...draft, minLateMonths: m })}>
                  {m} mois
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="lr-grid2">
          <label className="lr-field">
            <span className="lr-t">Mode de paiement</span>
            <input className="lr-in" value={draft.paymentMethod} maxLength={40} onChange={(e) => setDraft({ ...draft, paymentMethod: e.target.value })} placeholder="Orange Money" />
          </label>
          <label className="lr-field">
            <span className="lr-t">Numéro à créditer</span>
            <PhoneInput value={draft.paymentPhone} onChange={(v) => setDraft((d) => (d ? { ...d, paymentPhone: v } : d))} className="lr-in" />
          </label>
        </div>

        <label className="lr-field">
          <span className="lr-t">Titre (facultatif)</span>
          <input className="lr-in" value={draft.title} maxLength={120} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="{association} a besoin de vous !" />
        </label>
        <label className="lr-field">
          <span className="lr-t">Message (facultatif)</span>
          <textarea className="lr-in lr-ta" value={draft.message} maxLength={400} rows={3} onChange={(e) => setDraft({ ...draft, message: e.target.value })} placeholder="Laisser vide pour le message par défaut. Variables : {association} {prenom} {mode} {numero}" />
        </label>

        <div className="lr-phone" aria-label="Aperçu de la notification">
          <div className="lr-phone-top"><span>🔔 {view.association.name}</span><span>maintenant</span></div>
          <div className="lr-phone-title">{prev.title}</div>
          <div className="lr-phone-body">{prev.body}</div>
        </div>
        <div className="lr-d">Au clic : ouverture de <b>{view.clickUrl}</b> puis connexion si besoin.</div>
        <div className="lr-actions">
          <button type="button" className="lr-small" disabled={testing} onClick={runTest}>{testing ? 'Test en cours…' : '🔔 Tester sur mon téléphone'}</button>
        </div>
        {testMsg && <div className="lr-d" role="status">{testMsg}</div>}

        <div className="lr-actions">
          <button type="button" className="lr-btn" disabled={!dirty || saving} onClick={save}>{saving ? 'Enregistrement…' : 'Enregistrer les réglages'}</button>
        </div>
      </section>

      {/* ───────── Envoi manuel ───────── */}
      <section className="lr-card">
        <h3 className="lr-h3">📣 Envoyer une relance maintenant</h3>
        <p className="lr-d">Choisissez les bénéficiaires, puis envoyez. Fonctionne même si la relance automatique est désactivée.</p>

        {view.antennas.length > 0 && (
          <div className="lr-field">
            <span className="lr-t">Antennes {antennaIds.length === 0 && <em>(toutes)</em>}</span>
            <div className="lr-chips">
              {view.antennas.map((a) => (
                <button key={a.id} type="button" aria-pressed={antennaIds.includes(a.id)} className={`lr-chip ${antennaIds.includes(a.id) ? 'on' : ''}`} onClick={() => toggleAntenna(a.id)}>
                  {antennaIds.includes(a.id) ? '✓ ' : ''}{a.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <label className="lr-field">
          <span className="lr-t">Rechercher (nom, prénom, e-mail ou téléphone)</span>
          <input className="lr-in" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ex. diallo, aissata@…, 628…" />
        </label>

        <Toggle label="Ignorer ceux déjà relancés récemment" hint={`Pas de doublon : exclut les membres relancés depuis moins de ${draft.intervalDays} jours.`} on={onlyNotReminded} onChange={setOnlyNotReminded} />

        <div className="lr-sum" aria-live="polite">
          {listBusy ? 'Recherche…' : (
            <>
              <b>{list?.matching ?? 0}</b> membre{(list?.matching ?? 0) > 1 ? 's' : ''} en retard
              {list && list.matching > 0 && <> · <b>{list.stats.withDevice}</b> avec notifications actives</>}
              {list && list.stats.recentlyReminded > 0 && <> · <b>{list.stats.recentlyReminded}</b> déjà relancé{list.stats.recentlyReminded > 1 ? 's' : ''}</>}
            </>
          )}
        </div>

        {items.length > 0 && (
          <div className="lr-selbar">
            <button type="button" className="lr-small" onClick={() => setSelected(items.filter((i) => !(onlyNotReminded && i.recentlyReminded)).map((i) => i.id))}>Tout sélectionner</button>
            <button type="button" className="lr-small" onClick={() => setSelected([])} disabled={selected.length === 0}>Désélectionner</button>
          </div>
        )}

        <div className="lr-list">
          {items.map((m, i) => {
            const on = selected.includes(m.id);
            const skipped = onlyNotReminded && m.recentlyReminded;
            return (
              <button key={m.id} type="button" aria-pressed={on} disabled={skipped} className={`lr-m ${on ? 'on' : ''} ${skipped ? 'skip' : ''}`} style={{ animationDelay: `${Math.min(i, 12) * 0.03}s` }} onClick={() => toggleSel(m.id)}>
                <span className="lr-check" aria-hidden="true">{on ? '✓' : ''}</span>
                <span className="lr-m-main">
                  <span className="lr-m-name">{m.firstName} {m.lastName}</span>
                  <span className="lr-m-sub">{m.antennaName ?? 'Sans antenne'} · {m.phone ?? m.email}</span>
                  <span className="lr-pills">
                    <span className="lr-pill late">{m.lateMonths} mois de retard</span>
                    <span className={`lr-pill ${m.deviceCount > 0 ? 'dev' : 'nodev'}`}>{m.deviceCount > 0 ? '📱 notifiable' : 'sans notification'}</span>
                    <span className="lr-pill">{skipped ? 'déjà ' : ''}{fmtDate(m.lastReminderAt)}</span>
                  </span>
                </span>
              </button>
            );
          })}
          {list && items.length === 0 && !listBusy && <div className="lr-empty">Aucun membre en retard ne correspond à ces filtres. 🎉</div>}
          {list?.truncated && <div className="lr-d">Liste limitée aux 1000 premiers : affinez la recherche.</div>}
        </div>

        <button type="button" className="lr-small wide" aria-expanded={custom} onClick={() => setCustom(!custom)}>
          {custom ? '− Utiliser le message des réglages' : '✏️ Personnaliser le message de cet envoi'}
        </button>
        {custom && (
          <div className="lr-custom">
            <input className="lr-in" value={cTitle} maxLength={120} onChange={(e) => setCTitle(e.target.value)} placeholder={prev.title} />
            <textarea className="lr-in lr-ta" value={cMessage} rows={3} maxLength={400} onChange={(e) => setCMessage(e.target.value)} placeholder={prev.body} />
          </div>
        )}

        {!confirming ? (
          <div className="lr-actions">
            <button type="button" className="lr-btn red" disabled={targetCount === 0 || sending} onClick={() => setConfirming(true)}>
              {selected.length ? `Envoyer à ${selected.length} sélectionné${selected.length > 1 ? 's' : ''}` : `Envoyer à ${targetCount} membre${targetCount > 1 ? 's' : ''}`}
            </button>
          </div>
        ) : (
          <div className="lr-confirm" role="alertdialog">
            <b>Confirmer l&apos;envoi à {targetCount} membre{targetCount > 1 ? 's' : ''} ?</b>
            <span>Une notification est envoyée immédiatement (push + application).</span>
            <div className="lr-actions">
              <button type="button" className="lr-btn red" disabled={sending} onClick={send}>{sending ? 'Envoi…' : 'Oui, envoyer'}</button>
              <button type="button" className="lr-small" disabled={sending} onClick={() => setConfirming(false)}>Annuler</button>
            </div>
          </div>
        )}

        {result && (
          <div className="lr-result" role="status">
            <b>Envoi terminé</b>
            <span>✅ {result.notified} notifié{result.notified > 1 ? 's' : ''} dans l&apos;application · 📱 {result.pushDelivered} push livré{result.pushDelivered > 1 ? 's' : ''}</span>
            {result.noDevice > 0 && <span>ℹ️ {result.noDevice} sans appareil abonné : ils n&apos;ont pas encore activé les notifications sur leur téléphone (invitation affichée sur leur accueil) ; ils verront le message à leur prochaine connexion.</span>}
            {result.pushFailed > 0 && <span>⚠️ {result.pushFailed} échec{result.pushFailed > 1 ? 's' : ''}</span>}
            {result.skippedRecent > 0 && <span>⏭️ {result.skippedRecent} ignoré{result.skippedRecent > 1 ? 's' : ''} (déjà relancés)</span>}
          </div>
        )}
      </section>
    </div>
  );
}

function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="lr-row">
      <div>
        <div className="lr-t">{label}</div>
        <div className="lr-d">{hint}</div>
      </div>
      <button type="button" className={`lr-switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}><i /></button>
    </div>
  );
}

const CSS = `
  .lr-wrap { max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 1rem; }
  .lr-hero { display: flex; gap: 1rem; align-items: center; justify-content: space-between; background: linear-gradient(135deg, #9F1239, #E11D48 60%, #F97316); color: #fff; border-radius: 22px; padding: 1.3rem 1.4rem; box-shadow: 0 14px 34px rgba(225,29,72,.28); }
  .lr-h { margin: 0 0 .3rem; font-size: 1.2rem; font-weight: 800; }
  .lr-sub { margin: 0; font-size: .82rem; line-height: 1.5; opacity: .93; }
  .lr-count { min-width: 74px; text-align: center; background: rgba(255,255,255,.18); border-radius: 16px; padding: .6rem .5rem; }
  .lr-count b { display: block; font-size: 1.7rem; line-height: 1; }
  .lr-count span { font-size: .68rem; font-weight: 700; opacity: .92; }
  .lr-card { background: var(--bg-ffffff, #fff); border: 1px solid var(--bd-eef1f5, #EEF1F5); border-radius: 20px; box-shadow: 0 8px 26px rgba(15,23,42,.06); padding: 1.2rem; display: flex; flex-direction: column; gap: 1rem; }
  .lr-h3 { margin: 0; font-size: 1rem; font-weight: 800; color: var(--fg-0f172a, #0F172A); }
  .lr-t { font-size: .84rem; font-weight: 800; color: var(--fg-0f172a, #0F172A); display: block; }
  .lr-t em { font-weight: 600; color: var(--fg-64748b, #64748B); font-style: normal; }
  .lr-d { font-size: .75rem; color: var(--fg-64748b, #64748B); margin-top: .2rem; line-height: 1.45; word-break: break-word; }
  .lr-row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
  .lr-switch { flex: none; width: 52px; height: 30px; border-radius: 99px; border: none; cursor: pointer; background: var(--bg-cbd5e1, #CBD5E1); position: relative; transition: background .25s; padding: 0; }
  .lr-switch i { position: absolute; top: 3px; left: 3px; width: 24px; height: 24px; border-radius: 50%; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.25); transition: transform .25s cubic-bezier(.22,1,.36,1); }
  .lr-switch.on { background: #10B981; }
  .lr-switch.on i { transform: translateX(22px); }
  .lr-grid2 { display: grid; grid-template-columns: 1fr; gap: 1rem; }
  @media (min-width: 620px) { .lr-grid2 { grid-template-columns: 1fr 1fr; } }
  .lr-field { display: flex; flex-direction: column; gap: .45rem; }
  .lr-in { width: 100%; box-sizing: border-box; font-family: inherit; font-size: .88rem; padding: .7rem .85rem; border-radius: 13px; border: 1px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-f8fafc, #F8FAFC); color: var(--fg-0f172a, #0F172A); outline: none; }
  .lr-in:focus { border-color: #E11D48; box-shadow: 0 0 0 3px rgba(225,29,72,.14); }
  .lr-ta { resize: vertical; min-height: 76px; }
  .lr-chips { display: flex; flex-wrap: wrap; gap: .45rem; }
  .lr-chip { cursor: pointer; font-family: inherit; font-size: .76rem; font-weight: 800; padding: .45rem .85rem; border-radius: 99px; border: 1px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-ffffff, #fff); color: var(--fg-64748b, #64748B); transition: all .18s; }
  .lr-chip.on { background: #FFF1F2; border-color: #FDA4AF; color: #BE123C; }
  .lr-chip:active { transform: scale(.95); }
  .lr-phone { background: #0F172A; color: #fff; border-radius: 18px; padding: .85rem 1rem; box-shadow: 0 10px 26px rgba(15,23,42,.25); max-width: 420px; }
  .lr-phone-top { display: flex; justify-content: space-between; font-size: .68rem; opacity: .7; margin-bottom: .35rem; }
  .lr-phone-title { font-weight: 800; font-size: .92rem; }
  .lr-phone-body { font-size: .8rem; line-height: 1.45; opacity: .92; margin-top: .2rem; }
  .lr-actions { display: flex; flex-wrap: wrap; gap: .6rem; align-items: center; }
  .lr-btn { cursor: pointer; font-family: inherit; font-weight: 800; font-size: .86rem; color: #fff; background: linear-gradient(135deg, #2563EB, #1D4ED8); border: none; border-radius: 14px; padding: .8rem 1.3rem; min-height: 46px; box-shadow: 0 8px 20px rgba(37,99,235,.3); transition: transform .15s, opacity .2s; }
  .lr-btn.red { background: linear-gradient(135deg, #E11D48, #BE123C); box-shadow: 0 8px 20px rgba(225,29,72,.32); }
  .lr-btn:disabled { opacity: .45; cursor: not-allowed; box-shadow: none; }
  .lr-btn:not(:disabled):active { transform: scale(.97); }
  .lr-small { cursor: pointer; font-family: inherit; font-size: .76rem; font-weight: 800; padding: .55rem .9rem; border-radius: 12px; border: 1px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-ffffff, #fff); color: var(--fg-334155, #334155); box-shadow: 0 3px 10px rgba(15,23,42,.05); }
  .lr-small.wide { align-self: flex-start; }
  .lr-small:disabled { opacity: .5; }
  .lr-sum { font-size: .82rem; color: var(--fg-475569, #475569); }
  .lr-sum b { color: var(--fg-0f172a, #0F172A); }
  .lr-selbar { display: flex; gap: .5rem; flex-wrap: wrap; }
  .lr-list { display: flex; flex-direction: column; gap: .6rem; max-height: 560px; overflow-y: auto; padding: .15rem; }
  .lr-m { display: flex; gap: .75rem; align-items: flex-start; text-align: left; width: 100%; box-sizing: border-box; cursor: pointer; font-family: inherit; background: var(--bg-ffffff, #fff); border: 1.5px solid var(--bd-e2e8f0, #E2E8F0); border-radius: 16px; padding: .8rem .9rem; box-shadow: 0 4px 14px rgba(15,23,42,.04); animation: lrIn .4s cubic-bezier(.22,1,.36,1) both; transition: border-color .15s, background .15s; }
  .lr-m.on { border-color: #E11D48; background: #FFF1F2; }
  .lr-m.skip { opacity: .55; cursor: not-allowed; }
  @keyframes lrIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
  .lr-check { flex: none; width: 24px; height: 24px; border-radius: 8px; border: 2px solid var(--bd-cbd5e1, #CBD5E1); display: flex; align-items: center; justify-content: center; font-size: .8rem; font-weight: 900; color: #fff; }
  .lr-m.on .lr-check { background: #E11D48; border-color: #E11D48; }
  .lr-m-main { display: flex; flex-direction: column; gap: .25rem; min-width: 0; }
  .lr-m-name { font-weight: 800; font-size: .9rem; color: var(--fg-0f172a, #0F172A); }
  .lr-m-sub { font-size: .74rem; color: var(--fg-64748b, #64748B); word-break: break-all; }
  .lr-pills { display: flex; flex-wrap: wrap; gap: .35rem; margin-top: .15rem; }
  .lr-pill { font-size: .64rem; font-weight: 800; padding: .2rem .55rem; border-radius: 99px; background: var(--bg-f1f5f9, #F1F5F9); color: var(--fg-64748b, #64748B); }
  .lr-pill.late { background: #FEF2F2; color: #DC2626; }
  .lr-pill.dev { background: #ECFDF5; color: #059669; }
  .lr-pill.nodev { background: #FFF7ED; color: #C2410C; }
  .lr-custom { display: flex; flex-direction: column; gap: .6rem; }
  .lr-confirm, .lr-result { display: flex; flex-direction: column; gap: .5rem; border-radius: 16px; padding: .9rem 1rem; font-size: .82rem; }
  .lr-confirm { background: #FFFBEB; border: 1px solid #FDE68A; color: #92400E; }
  .lr-result { background: var(--bg-ecfdf5, #ECFDF5); border: 1px solid var(--bd-a7f3d0, #A7F3D0); color: var(--fg-059669, #059669); }
  .lr-err, .lr-ok, .lr-warn, .lr-empty { border-radius: 14px; padding: .8rem 1rem; font-size: .82rem; font-weight: 700; }
  .lr-err { background: var(--bg-fef2f2, #FEF2F2); color: var(--fg-dc2626, #DC2626); border: 1px solid var(--bd-fecaca, #FECACA); }
  .lr-ok { background: var(--bg-ecfdf5, #ECFDF5); color: var(--fg-059669, #059669); border: 1px solid var(--bd-a7f3d0, #A7F3D0); }
  .lr-warn { background: #FFFBEB; color: #92400E; border: 1px solid #FDE68A; }
  .lr-empty { background: var(--bg-f8fafc, #F8FAFC); color: var(--fg-64748b, #64748B); text-align: center; }
  .lr-skel { height: 280px; border-radius: 22px; background: var(--bg-f1f5f9, #F1F5F9); animation: lrPulse 1.2s ease-in-out infinite; }
  @keyframes lrPulse { 50% { opacity: .5; } }
  @media (prefers-reduced-motion: reduce) { .lr-m, .lr-skel { animation: none; } }
`;
