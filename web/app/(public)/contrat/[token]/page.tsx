// web/app/(public)/contrat/[token]/page.tsx
//
// v1.0 — 🆕 NOUVEAU : page PUBLIQUE de signature du contrat Grand Chef ⇄ association (lien reçu par e-mail).
//   Parcours : lecture du contrat → « Signer le contrat » → l'application envoie un code à 4 chiffres à
//   l'e-mail du gérant → saisie du code + nom complet + case d'acceptation → contrat signé (PDF + certificat
//   par e-mail). Mobile d'abord : cartes animées, barre d'action fixe, feuille de signature plein écran.
//   Page en français uniquement (document juridique). Couleurs en var(--rôle-couleur, couleur d'origine).
//
'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { publicContractApi, type PublicContractView } from '../../../../lib/contract-api';
import { ContractDocumentView } from '../../../../components/contract/ContractDocumentView';

const CSS = `
  .ct-page { min-height: 100vh; background: var(--bg-f3f4f6, #F3F4F6); font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif; color: var(--fg-111827, #111827); padding-bottom: 7rem; box-sizing: border-box; }
  .ct-hero { background: linear-gradient(135deg, #1448C8 0%, #2563EB 55%, #4F46E5 100%); color: #fff; padding: clamp(1.4rem, 5vw, 2.6rem) 1rem 4.2rem; }
  .ct-wrap { max-width: 880px; margin: 0 auto; }
  .ct-brand { font-size: .72rem; letter-spacing: .12em; text-transform: uppercase; font-weight: 700; color: #DBEAFE; margin: 0 0 .5rem; }
  .ct-title { font-size: clamp(1.25rem, 4.6vw, 2rem); font-weight: 800; line-height: 1.2; margin: 0 0 .4rem; letter-spacing: -.02em; }
  .ct-ref { font-size: .82rem; color: #DBEAFE; margin: 0; }
  .ct-chip { display: inline-flex; align-items: center; gap: .35rem; padding: .3rem .75rem; border-radius: 999px; font-size: .74rem; font-weight: 800; margin-bottom: .9rem; background: rgba(255,255,255,.16); border: 1px solid rgba(255,255,255,.35); }
  .ct-main { max-width: 880px; margin: -2.8rem auto 0; padding: 0 1rem; display: flex; flex-direction: column; gap: 1rem; }
  .ct-card { background: var(--bg-ffffff, #FFFFFF); border: 1px solid var(--bd-e5e7eb, #E5E7EB); border-radius: 18px; box-shadow: 0 10px 30px rgba(15,23,42,.08); padding: clamp(1rem, 3.5vw, 1.6rem); animation: ct-in .45s ease-out both; }
  .ct-card:nth-child(2) { animation-delay: .06s; } .ct-card:nth-child(3) { animation-delay: .12s; }
  .ct-h { font-size: .78rem; font-weight: 800; letter-spacing: .07em; text-transform: uppercase; color: var(--fg-3b82f6, #1448C8); margin: 0 0 .8rem; }
  .ct-sum { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: .65rem; }
  .ct-sum-i { background: var(--bg-f8fafc, #F8FAFC); border: 1px solid var(--bd-e5e7eb, #E5E7EB); border-radius: 14px; padding: .7rem .85rem; animation: ct-pop .4s ease-out both; }
  .ct-sum-l { font-size: .7rem; font-weight: 700; color: var(--fg-6b7280, #6B7280); text-transform: uppercase; letter-spacing: .04em; }
  .ct-sum-v { font-size: 1.02rem; font-weight: 800; margin-top: .15rem; word-break: break-word; }
  .ct-doc { max-height: 62vh; overflow-y: auto; padding-right: .5rem; border-radius: 12px; -webkit-overflow-scrolling: touch; }
  .ct-doc-bar { display: flex; flex-wrap: wrap; gap: .6rem; align-items: center; justify-content: space-between; margin-bottom: .8rem; }
  .ct-btn { appearance: none; border: none; cursor: pointer; font-family: inherit; font-weight: 800; border-radius: 14px; padding: .85rem 1.2rem; font-size: .95rem; transition: transform .15s, box-shadow .15s, opacity .15s; }
  .ct-btn:disabled { opacity: .55; cursor: not-allowed; }
  .ct-btn:active:not(:disabled) { transform: scale(.98); }
  .ct-primary { background: linear-gradient(135deg, #047857, #10B981); color: #fff; box-shadow: 0 8px 20px rgba(4,120,87,.28); }
  .ct-blue { background: linear-gradient(135deg, #1448C8, #2563EB); color: #fff; box-shadow: 0 8px 20px rgba(20,72,200,.28); }
  .ct-ghost { background: var(--bg-eff6ff, #EFF6FF); color: #1D4ED8; border: 1px solid var(--bd-bfdbfe, #BFDBFE); text-decoration: none; display: inline-block; font-size: .85rem; padding: .6rem 1rem; }
  .ct-bar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 20; background: var(--bg-ffffff, #FFFFFF); border-top: 1px solid var(--bd-e5e7eb, #E5E7EB); box-shadow: 0 -8px 24px rgba(15,23,42,.1); padding: .75rem 1rem calc(.75rem + env(safe-area-inset-bottom)); }
  .ct-bar-in { max-width: 880px; margin: 0 auto; display: flex; gap: .75rem; align-items: center; justify-content: space-between; }
  .ct-bar-txt { font-size: .78rem; color: var(--fg-475569, #475569); line-height: 1.35; }
  .ct-bar .ct-btn { white-space: nowrap; }
  .ct-state { text-align: center; padding: 2.2rem 1rem; }
  .ct-ok-ico { width: 76px; height: 76px; border-radius: 50%; background: var(--bg-d1fae5, #D1FAE5); color: #047857; display: inline-flex; align-items: center; justify-content: center; font-size: 2.2rem; animation: ct-pop .5s cubic-bezier(.2,1.4,.4,1) both; }
  .ct-ko-ico { width: 76px; height: 76px; border-radius: 50%; background: var(--bg-fee2e2, #FEE2E2); color: #B91C1C; display: inline-flex; align-items: center; justify-content: center; font-size: 2.2rem; }
  .ct-sheet-bg { position: fixed; inset: 0; background: rgba(15,23,42,.55); z-index: 40; display: flex; align-items: flex-end; justify-content: center; animation: ct-fade .2s ease-out both; }
  @media (min-width: 700px) { .ct-sheet-bg { align-items: center; } }
  .ct-sheet { width: 100%; max-width: 480px; background: var(--bg-ffffff, #FFFFFF); border-radius: 22px 22px 0 0; padding: 1.3rem 1.2rem calc(1.3rem + env(safe-area-inset-bottom)); max-height: 94vh; overflow-y: auto; animation: ct-up .3s cubic-bezier(.2,.9,.3,1) both; box-shadow: 0 -10px 40px rgba(0,0,0,.25); }
  @media (min-width: 700px) { .ct-sheet { border-radius: 22px; } }
  .ct-sheet h3 { margin: 0 0 .3rem; font-size: 1.15rem; font-weight: 800; }
  .ct-sheet p { margin: 0 0 .9rem; font-size: .88rem; color: var(--fg-475569, #475569); line-height: 1.5; }
  .ct-steps { display: flex; gap: .4rem; margin-bottom: 1rem; }
  .ct-step { flex: 1; height: 5px; border-radius: 99px; background: var(--bg-e5e7eb, #E5E7EB); transition: background .3s; }
  .ct-step.on { background: #2563EB; }
  .ct-otp { display: flex; gap: .6rem; justify-content: center; margin: .4rem 0 1rem; }
  .ct-otp input { width: 3.4rem; height: 4.1rem; text-align: center; font-size: 1.9rem; font-weight: 800; border-radius: 14px; border: 2px solid var(--bd-e5e7eb, #E5E7EB); background: var(--bg-f8fafc, #F8FAFC); color: var(--fg-111827, #111827); outline: none; transition: border-color .15s, box-shadow .15s; font-family: inherit; }
  .ct-otp input:focus { border-color: #2563EB; box-shadow: 0 0 0 4px rgba(37,99,235,.15); }
  .ct-otp.err input { border-color: #DC2626; animation: ct-shake .35s; }
  .ct-field { display: flex; flex-direction: column; gap: .3rem; margin-bottom: .9rem; }
  .ct-field label { font-size: .72rem; font-weight: 800; text-transform: uppercase; letter-spacing: .05em; color: var(--fg-334155, #334155); }
  .ct-input { font-family: inherit; font-size: 1rem; padding: .8rem 1rem; border-radius: 12px; border: 1px solid var(--bd-e5e7eb, #E5E7EB); background: var(--bg-f8fafc, #F8FAFC); color: var(--fg-111827, #111827); outline: none; width: 100%; box-sizing: border-box; }
  .ct-input:focus { border-color: #2563EB; box-shadow: 0 0 0 3px rgba(37,99,235,.15); background: var(--bg-ffffff, #FFFFFF); }
  .ct-check { display: flex; gap: .65rem; align-items: flex-start; font-size: .85rem; line-height: 1.45; margin-bottom: 1rem; cursor: pointer; }
  .ct-check input { width: 1.25rem; height: 1.25rem; margin-top: .1rem; flex: none; accent-color: #047857; }
  .ct-err { background: var(--bg-fef2f2, #FEF2F2); color: var(--fg-b91c1c, #B91C1C); border: 1px solid var(--bd-fecaca, #FECACA); border-radius: 12px; padding: .65rem .85rem; font-size: .84rem; font-weight: 600; margin-bottom: .9rem; }
  .ct-note { background: var(--bg-fffbeb, #FFFBEB); color: var(--fg-92400e, #92400E); border: 1px solid var(--bd-fde68a, #FDE68A); border-radius: 12px; padding: .65rem .85rem; font-size: .8rem; margin-bottom: .9rem; }
  .ct-link { background: none; border: none; color: #2563EB; font-weight: 700; cursor: pointer; font-family: inherit; font-size: .85rem; padding: .3rem; }
  .ct-link:disabled { color: var(--fg-9ca3af, #9CA3AF); cursor: not-allowed; }
  .ct-row { display: flex; justify-content: space-between; align-items: center; gap: .5rem; }
  .ct-spin { width: 38px; height: 38px; border-radius: 50%; border: 4px solid var(--bd-e5e7eb, #E5E7EB); border-top-color: #2563EB; animation: ct-rot 1s linear infinite; margin: 0 auto; }
  @keyframes ct-in { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
  @keyframes ct-pop { from { opacity: 0; transform: scale(.85); } to { opacity: 1; transform: none; } }
  @keyframes ct-fade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes ct-up { from { transform: translateY(40px); opacity: 0; } to { transform: none; opacity: 1; } }
  @keyframes ct-rot { to { transform: rotate(360deg); } }
  @keyframes ct-shake { 0%,100% { transform: translateX(0); } 25% { transform: translateX(-6px); } 75% { transform: translateX(6px); } }
  @media (max-width: 380px) { .ct-otp input { width: 2.9rem; height: 3.6rem; font-size: 1.6rem; } .ct-bar-in { flex-direction: column; align-items: stretch; } .ct-bar .ct-btn { width: 100%; } }
`;

function formatWhen(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC`;
}

export default function ContractSignPage() {
  const params = useParams();
  const token = Array.isArray(params?.token) ? params.token[0] : (params?.token as string | undefined);

  const [view, setView] = useState<PublicContractView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [sheet, setSheet] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [sending, setSending] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [digits, setDigits] = useState(['', '', '', '']);
  const [signerName, setSignerName] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [read, setRead] = useState(false);
  const [signing, setSigning] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  // (chaîne de promesses plutôt qu'async/await : évite l'erreur ESLint react-hooks/set-state-in-effect)
  const load = useCallback((): Promise<void> => {
    if (!token) return Promise.resolve();
    return publicContractApi.get(token)
      .then((v) => { setView(v); setLoadError(null); })
      .catch((e: unknown) => { setLoadError(e instanceof Error ? e.message : 'Contrat introuvable ou lien expiré.'); })
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!sheet) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [sheet]);

  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const code = digits.join('');

  const requestCode = async () => {
    if (!token) return;
    setSending(true);
    setFormError(null);
    try {
      const r = await publicContractApi.requestCode(token);
      setMaskedEmail(r.maskedEmail);
      setResendAt(Date.now() + r.resendAfterSeconds * 1000);
      setNow(Date.now());
      setDigits(['', '', '', '']);
      setStep(2);
      setTimeout(() => inputs.current[0]?.focus(), 120);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Impossible d'envoyer le code.");
    } finally {
      setSending(false);
    }
  };

  const setDigit = (i: number, v: string) => {
    const clean = v.replace(/\D/g, '');
    if (clean.length > 1) {
      // collage du code complet
      const arr = clean.slice(0, 4).split('');
      setDigits([arr[0] ?? '', arr[1] ?? '', arr[2] ?? '', arr[3] ?? '']);
      inputs.current[Math.min(arr.length, 3)]?.focus();
      return;
    }
    setDigits((d) => d.map((x, idx) => (idx === i ? clean : x)));
    if (clean && i < 3) inputs.current[i + 1]?.focus();
  };

  const onKey = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) inputs.current[i - 1]?.focus();
  };

  const sign = async () => {
    if (!token) return;
    setSigning(true);
    setFormError(null);
    try {
      await publicContractApi.sign(token, { code, signerName: signerName.trim(), accepted });
      setSheet(false);
      await load();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Signature impossible.');
      setShake(true);
      setTimeout(() => setShake(false), 400);
    } finally {
      setSigning(false);
    }
  };

  const canSubmit = code.length === 4 && signerName.trim().split(/\s+/).length >= 2 && accepted && !signing;
  const status = view?.status;
  const signed = status === 'SIGNED';
  const cancelled = status === 'CANCELLED';
  const doc = view?.document ?? null;
  const pdfHref = useMemo(() => (token ? publicContractApi.pdfUrl(token) : '#'), [token]);

  return (
    <div className="ct-page">
      <style>{CSS}</style>

      {loading && !view ? (
        <div className="ct-main" style={{ paddingTop: '4rem' }}>
          <div className="ct-card ct-state"><div className="ct-spin" /><p style={{ marginTop: '1rem' }}>Chargement du contrat…</p></div>
        </div>
      ) : loadError || !view ? (
        <div className="ct-main" style={{ paddingTop: '4rem' }}>
          <div className="ct-card ct-state">
            <div className="ct-ko-ico">!</div>
            <h1 style={{ fontSize: '1.2rem', margin: '1rem 0 .4rem' }}>Lien invalide ou expiré</h1>
            <p style={{ color: 'var(--fg-6b7280, #6B7280)', margin: 0 }}>{loadError ?? 'Ce contrat est introuvable.'} Demandez un nouveau lien à votre contact AssoGlobal.</p>
          </div>
        </div>
      ) : (
        <>
          <header className="ct-hero">
            <div className="ct-wrap">
              <p className="ct-brand">AssoGlobal · Contrat de plateforme</p>
              <span className="ct-chip">{signed ? '✔ Signé électroniquement' : cancelled ? '✕ Contrat annulé' : '● En attente de votre signature'}</span>
              <h1 className="ct-title">{doc?.title ?? `Contrat — ${view.associationName}`}</h1>
              <p className="ct-ref">Réf. {view.reference} · {view.associationName}</p>
            </div>
          </header>

          <main className="ct-main">
            {signed && (
              <div className="ct-card ct-state">
                <div className="ct-ok-ico">✓</div>
                <h2 style={{ fontSize: '1.25rem', margin: '1rem 0 .4rem' }}>Contrat signé, merci !</h2>
                <p style={{ color: 'var(--fg-475569, #475569)', margin: '0 0 1rem', lineHeight: 1.55 }}>
                  Signé par <b>{view.signedName}</b> le {formatWhen(view.signedAt)}. L&apos;exemplaire signé avec son certificat vous a été envoyé par e-mail.
                </p>
                <a className="ct-btn ct-primary" style={{ textDecoration: 'none', display: 'inline-block' }} href={pdfHref}>Télécharger le contrat signé (PDF)</a>
              </div>
            )}

            {cancelled && (
              <div className="ct-card ct-state">
                <div className="ct-ko-ico">✕</div>
                <h2 style={{ fontSize: '1.2rem', margin: '1rem 0 .4rem' }}>Ce contrat a été annulé</h2>
                <p style={{ color: 'var(--fg-6b7280, #6B7280)', margin: 0 }}>Il ne peut plus être signé. Contactez AssoGlobal pour recevoir un nouveau contrat.</p>
              </div>
            )}

            {!cancelled && view.summary.length > 0 && (
              <section className="ct-card">
                <h2 className="ct-h">L&apos;essentiel en un coup d&apos;œil</h2>
                <div className="ct-sum">
                  {view.summary.map((r, i) => (
                    <div className="ct-sum-i" key={i} style={{ animationDelay: `${i * 0.05}s` }}>
                      <div className="ct-sum-l">{r.label}</div>
                      <div className="ct-sum-v">{r.value}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {doc && (
              <section className="ct-card">
                <div className="ct-doc-bar">
                  <h2 className="ct-h" style={{ margin: 0 }}>Texte intégral du contrat</h2>
                  <a className="ct-btn ct-ghost" href={pdfHref}>⬇ Télécharger le PDF</a>
                </div>
                <div className="ct-doc"><ContractDocumentView doc={doc} /></div>
              </section>
            )}
          </main>

          {status === 'PENDING_SIGNATURE' && (
            <div className="ct-bar">
              <div className="ct-bar-in">
                <label className="ct-bar-txt" style={{ display: 'flex', gap: '.55rem', alignItems: 'flex-start', cursor: 'pointer' }}>
                  <input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} style={{ width: '1.2rem', height: '1.2rem', marginTop: '.1rem', flex: 'none', accentColor: '#047857' }} />
                  <span>J&apos;ai lu le contrat et ses annexes.<br /><span style={{ opacity: 0.8 }}>Code de signature envoyé à <b>{view.maskedEmail}</b></span></span>
                </label>
                <button className="ct-btn ct-primary" disabled={!read} onClick={() => { setSheet(true); setStep(1); setFormError(null); }}>
                  ✍ Signer le contrat
                </button>
              </div>
            </div>
          )}

          {sheet && (
            <div className="ct-sheet-bg" onClick={(e) => { if (e.target === e.currentTarget && !signing) setSheet(false); }}>
              <div className="ct-sheet" role="dialog" aria-modal="true" aria-label="Signature du contrat">
                <div className="ct-steps"><div className="ct-step on" /><div className={`ct-step${step === 2 ? ' on' : ''}`} /></div>

                {step === 1 ? (
                  <>
                    <h3>Signer le contrat</h3>
                    <p>Pour confirmer votre identité, nous envoyons un <b>code à 4 chiffres</b> à l&apos;adresse <b>{view.maskedEmail}</b>. Il est valable 15 minutes.</p>
                    {formError && <div className="ct-err">{formError}</div>}
                    <button className="ct-btn ct-blue" style={{ width: '100%' }} disabled={sending} onClick={requestCode}>
                      {sending ? 'Envoi du code…' : 'Recevoir mon code par e-mail'}
                    </button>
                    <div style={{ textAlign: 'center', marginTop: '.6rem' }}>
                      <button className="ct-link" onClick={() => setSheet(false)}>Annuler</button>
                    </div>
                  </>
                ) : (
                  <>
                    <h3>Entrez votre code</h3>
                    <p>Code envoyé à <b>{maskedEmail || view.maskedEmail}</b>. Pensez à vérifier vos courriers indésirables.</p>
                    <div className={`ct-otp${shake ? ' err' : ''}`}>
                      {digits.map((d, i) => (
                        <input
                          key={i}
                          ref={(el) => { inputs.current[i] = el; }}
                          value={d}
                          inputMode="numeric"
                          autoComplete={i === 0 ? 'one-time-code' : 'off'}
                          maxLength={4}
                          aria-label={`Chiffre ${i + 1}`}
                          onChange={(e) => setDigit(i, e.target.value)}
                          onKeyDown={(e) => onKey(i, e)}
                          onFocus={(e) => e.target.select()}
                        />
                      ))}
                    </div>
                    <div className="ct-field">
                      <label htmlFor="ct-name">Vos nom et prénom (tels qu&apos;ils figureront sur la signature)</label>
                      <input id="ct-name" className="ct-input" value={signerName} onChange={(e) => setSignerName(e.target.value)} placeholder="Ex. Mamadou Diallo" autoComplete="name" />
                    </div>
                    <label className="ct-check">
                      <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
                      <span>Je déclare avoir le pouvoir d&apos;engager <b>{view.associationName}</b>, avoir lu le contrat et l&apos;accepter sans réserve. Je comprends que la saisie de ce code vaut signature électronique.</span>
                    </label>
                    {formError && <div className="ct-err">{formError}</div>}
                    <button className="ct-btn ct-primary" style={{ width: '100%' }} disabled={!canSubmit} onClick={sign}>
                      {signing ? 'Signature en cours…' : '✍ Signer le contrat'}
                    </button>
                    <div className="ct-row" style={{ marginTop: '.5rem' }}>
                      <button className="ct-link" disabled={wait > 0 || sending} onClick={requestCode}>
                        {wait > 0 ? `Renvoyer le code (${wait} s)` : 'Renvoyer le code'}
                      </button>
                      <button className="ct-link" onClick={() => setSheet(false)} disabled={signing}>Fermer</button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
