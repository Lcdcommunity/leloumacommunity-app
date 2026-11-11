// web/components/contract/ContractTermsFields.tsx
//
// v1.0 — 🆕 NOUVEAU : champs « contrat » du formulaire de création d'une association (et de la création d'un
//   contrat pour une association existante) : type achat / location, montant, devise, périodicité, durée,
//   reconduction, préavis, acompte / dépôt de garantie, délais et moyens de paiement, taxes, pénalités,
//   commission, support, clauses particulières, forme juridique et fonction du signataire.
//   Autonome (styles préfixés ctf-), mobile d'abord, couleurs var(--rôle-couleur, couleur d'origine).
//
'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import type { BillingPeriod, ContractForm, TaxMode } from '../../lib/contract-api';

const CURRENCIES: Array<{ v: string; l: string }> = [
  { v: 'EUR', l: 'Euro (EUR)' },
  { v: 'GNF', l: 'Franc guinéen (GNF)' },
  { v: 'XOF', l: 'Franc CFA (XOF)' },
  { v: 'USD', l: 'Dollar américain (USD)' },
  { v: 'GBP', l: 'Livre sterling (GBP)' },
  { v: 'CHF', l: 'Franc suisse (CHF)' },
  { v: 'CAD', l: 'Dollar canadien (CAD)' },
];

const BILLING: Array<{ v: BillingPeriod; l: string; months: number }> = [
  { v: 'MONTHLY', l: 'Mensuelle', months: 1 },
  { v: 'QUARTERLY', l: 'Trimestrielle', months: 3 },
  { v: 'SEMIANNUAL', l: 'Semestrielle', months: 6 },
  { v: 'ANNUAL', l: 'Annuelle', months: 12 },
  { v: 'ONE_TIME', l: 'Paiement unique (toute la durée)', months: 0 },
];

const TAX: Array<{ v: TaxMode; l: string }> = [
  { v: 'INCLUDING_TAX', l: 'Toutes taxes comprises' },
  { v: 'EXCLUDING_TAX', l: 'Hors taxes (taxes en sus)' },
  { v: 'NOT_SUBJECT', l: 'Non assujetti aux taxes' },
];

const CURRENCY_BY_COUNTRY: Record<string, string> = {
  guinee: 'GNF', guinea: 'GNF', 'republique de guinee': 'GNF',
  senegal: 'XOF', mali: 'XOF', "cote d'ivoire": 'XOF', 'cote divoire': 'XOF', 'ivory coast': 'XOF', 'burkina faso': 'XOF',
  niger: 'XOF', togo: 'XOF', benin: 'XOF', 'guinee bissau': 'XOF', 'guinee-bissau': 'XOF',
  france: 'EUR', belgique: 'EUR', belgium: 'EUR', allemagne: 'EUR', germany: 'EUR', espagne: 'EUR', spain: 'EUR', italie: 'EUR', italy: 'EUR',
  portugal: 'EUR', 'pays-bas': 'EUR', 'pays bas': 'EUR', netherlands: 'EUR', luxembourg: 'EUR', irlande: 'EUR', ireland: 'EUR',
  'royaume-uni': 'GBP', 'royaume uni': 'GBP', uk: 'GBP', 'united kingdom': 'GBP', angleterre: 'GBP',
  suisse: 'CHF', switzerland: 'CHF', canada: 'CAD',
  'etats-unis': 'USD', 'etats unis': 'USD', usa: 'USD', 'united states': 'USD',
};

export function suggestCurrency(country: string): string | null {
  const key = country.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
  return CURRENCY_BY_COUNTRY[key] ?? null;
}

function toNum(v: string): number | null {
  if (v.trim() === '') return null;
  const n = Number(v.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function money(n: number, cur: string): string {
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: cur, maximumFractionDigits: cur === 'GNF' || cur === 'XOF' ? 0 : 2 }).format(n);
  } catch {
    return `${n} ${cur}`;
  }
}

/** Total prévisionnel affiché en direct (même règle que l'échéancier du contrat). */
export function contractTotal(f: ContractForm): number | null {
  const amount = toNum(f.amount);
  if (amount === null || amount <= 0) return null;
  if (f.type === 'PURCHASE') return amount;
  if (f.billingPeriod === 'ONE_TIME') return amount;
  const dur = toNum(f.durationMonths) ?? 12;
  const step = BILLING.find((b) => b.v === f.billingPeriod)?.months ?? 1;
  return amount * Math.ceil(dur / step);
}

const CSS = `
  .ctf { font-family: 'Inter', system-ui, sans-serif; color: var(--fg-0f172a, #0F172A); }
  .ctf * { box-sizing: border-box; }
  .ctf-types { display: grid; grid-template-columns: 1fr 1fr; gap: .6rem; margin-bottom: 1rem; }
  @media (max-width: 420px) { .ctf-types { grid-template-columns: 1fr; } }
  .ctf-type { position: relative; text-align: left; cursor: pointer; border-radius: 14px; border: 2px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-f8fafc, #F8FAFC); padding: .85rem .9rem; font-family: inherit; transition: transform .15s, border-color .2s, box-shadow .2s, background .2s; color: inherit; }
  .ctf-type:hover { transform: translateY(-2px); }
  .ctf-type.on { border-color: #7C3AED; background: var(--bg-f5f3ff, #F5F3FF); box-shadow: 0 8px 22px rgba(124,58,237,.18); animation: ctf-pop .25s ease-out; }
  .ctf-type b { display: block; font-size: .95rem; margin-bottom: .15rem; }
  .ctf-type span { font-size: .75rem; color: var(--fg-64748b, #64748B); line-height: 1.35; display: block; }
  .ctf-type i { position: absolute; top: .55rem; right: .65rem; width: 1.3rem; height: 1.3rem; border-radius: 50%; border: 2px solid var(--bd-cbd5e1, #CBD5E1); display: flex; align-items: center; justify-content: center; font-style: normal; font-size: .7rem; color: transparent; }
  .ctf-type.on i { background: #7C3AED; border-color: #7C3AED; color: #fff; }
  .ctf-grid { display: grid; grid-template-columns: 1fr; gap: .8rem; }
  @media (min-width: 560px) { .ctf-grid.two { grid-template-columns: 1fr 1fr; } }
  .ctf-f { display: flex; flex-direction: column; gap: .3rem; min-width: 0; }
  .ctf-l { font-size: .7rem; font-weight: 700; color: var(--fg-334155, #334155); text-transform: uppercase; letter-spacing: .05em; margin-left: .2rem; }
  .ctf-h { font-size: .66rem; color: var(--fg-64748b, #64748B); margin-left: .2rem; line-height: 1.35; }
  .ctf-in { font-family: inherit; font-size: .88rem; font-weight: 500; color: var(--fg-0f172a, #0F172A); padding: .7rem .9rem; width: 100%; background: var(--bg-f1f5f9, #F1F5F9); border-radius: 10px; border: 1px solid transparent; outline: none; transition: all .2s; min-height: 42px; }
  .ctf-in:focus { background: var(--bg-ffffff, #FFFFFF); border-color: #8B5CF6; box-shadow: 0 0 0 3px rgba(139,92,246,.15); }
  textarea.ctf-in { min-height: 96px; resize: vertical; line-height: 1.5; }
  .ctf-sep { font-size: .72rem; font-weight: 800; letter-spacing: .07em; text-transform: uppercase; color: #7C3AED; margin: 1.2rem 0 .6rem; display: flex; align-items: center; gap: .5rem; }
  .ctf-sep::after { content: ''; flex: 1; height: 1px; background: var(--bd-e2e8f0, #E2E8F0); }
  .ctf-chips { display: flex; gap: .4rem; flex-wrap: wrap; margin-top: .3rem; }
  .ctf-chip { cursor: pointer; border: 1px solid var(--bd-e2e8f0, #E2E8F0); background: var(--bg-ffffff, #FFFFFF); color: var(--fg-334155, #334155); border-radius: 999px; padding: .25rem .7rem; font-size: .75rem; font-weight: 700; font-family: inherit; }
  .ctf-chip.on { background: #7C3AED; border-color: #7C3AED; color: #fff; }
  .ctf-sw { display: flex; align-items: center; gap: .7rem; cursor: pointer; background: var(--bg-f1f5f9, #F1F5F9); border-radius: 12px; padding: .65rem .85rem; min-height: 46px; }
  .ctf-sw input { width: 1.15rem; height: 1.15rem; accent-color: #7C3AED; flex: none; }
  .ctf-sw span { font-size: .82rem; font-weight: 600; line-height: 1.3; }
  .ctf-recap { margin-top: 1.1rem; border-radius: 16px; background: linear-gradient(135deg, #1E1B4B, #4C1D95 55%, #7C3AED); color: #fff; padding: 1rem 1.1rem; display: flex; flex-wrap: wrap; gap: .5rem 1.4rem; align-items: center; justify-content: space-between; animation: ctf-pop .3s ease-out; }
  .ctf-recap small { display: block; font-size: .68rem; letter-spacing: .06em; text-transform: uppercase; opacity: .8; }
  .ctf-recap b { font-size: 1.3rem; font-weight: 800; }
  .ctf-off { background: var(--bg-fffbeb, #FFFBEB); color: var(--fg-92400e, #92400E); border: 1px solid var(--bd-fde68a, #FDE68A); border-radius: 12px; padding: .7rem .9rem; font-size: .8rem; line-height: 1.45; }
  @keyframes ctf-pop { from { opacity: .4; transform: scale(.97); } to { opacity: 1; transform: none; } }
`;

export interface ContractTermsFieldsProps {
  value: ContractForm;
  onChange: (next: ContractForm) => void;
  /** Pays de l'association : sert à proposer la devise par défaut tant qu'elle n'est pas choisie à la main. */
  countryHint?: string;
  /** Affiche l'interrupteur « générer et envoyer le contrat » (création d'association). */
  showToggle?: boolean;
}

export function ContractTermsFields({ value: f, onChange, countryHint, showToggle = true }: ContractTermsFieldsProps) {
  const touchedCurrency = useRef(false);
  const set = <K extends keyof ContractForm>(k: K, v: ContractForm[K]) => onChange({ ...f, [k]: v });

  useEffect(() => {
    if (touchedCurrency.current || !countryHint) return;
    const s = suggestCurrency(countryHint);
    if (s && s !== f.currency) onChange({ ...f, currency: s });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countryHint]);

  const total = useMemo(() => contractTotal(f), [f]);
  const isRental = f.type === 'RENTAL';
  const periodic = isRental && f.billingPeriod !== 'ONE_TIME';
  const amountLabel = !isRental ? "Prix d'achat *" : periodic ? 'Loyer par période *' : 'Loyer total *';

  if (!f.enabled && showToggle) {
    return (
      <div className="ctf">
        <style>{CSS}</style>
        <label className="ctf-sw" style={{ marginBottom: '.8rem' }}>
          <input type="checkbox" checked={f.enabled} onChange={(e) => set('enabled', e.target.checked)} />
          <span>Générer le contrat et l&apos;envoyer au gérant avec ses accès</span>
        </label>
        <div className="ctf-off">Aucun contrat ne sera créé. Vous pourrez en générer un plus tard depuis la fiche de l&apos;association.</div>
      </div>
    );
  }

  return (
    <div className="ctf">
      <style>{CSS}</style>

      {showToggle && (
        <label className="ctf-sw" style={{ marginBottom: '1rem' }}>
          <input type="checkbox" checked={f.enabled} onChange={(e) => set('enabled', e.target.checked)} />
          <span>Générer le contrat et l&apos;envoyer au gérant avec ses accès (e-mail unique)</span>
        </label>
      )}

      <div className="ctf-types" role="radiogroup" aria-label="Type de contrat">
        <button type="button" role="radio" aria-checked={!isRental} className={`ctf-type${!isRental ? ' on' : ''}`} onClick={() => set('type', 'PURCHASE')}>
          <i>✓</i><b>🏷️ Achat</b><span>Licence perpétuelle, prix payé une fois, support inclus pendant une période.</span>
        </button>
        <button type="button" role="radio" aria-checked={isRental} className={`ctf-type${isRental ? ' on' : ''}`} onClick={() => set('type', 'RENTAL')}>
          <i>✓</i><b>🔁 Location</b><span>Abonnement : loyer périodique pendant une durée, avec ou sans reconduction.</span>
        </button>
      </div>

      <div className="ctf-grid two">
        <div className="ctf-f">
          <label className="ctf-l">{amountLabel}</label>
          <input className="ctf-in" inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value)} placeholder="Ex : 1500" required />
          <span className="ctf-h">{!isRental ? 'Prix total de la licence.' : periodic ? 'Montant facturé à chaque période.' : 'Montant total pour toute la durée.'}</span>
        </div>
        <div className="ctf-f">
          <label className="ctf-l">Devise *</label>
          <select className="ctf-in" value={f.currency} onChange={(e) => { touchedCurrency.current = true; set('currency', e.target.value); }}>
            {CURRENCIES.map((c) => <option key={c.v} value={c.v}>{c.l}</option>)}
          </select>
        </div>
      </div>

      {isRental ? (
        <>
          <div className="ctf-sep">Location</div>
          <div className="ctf-grid two">
            <div className="ctf-f">
              <label className="ctf-l">Périodicité du loyer</label>
              <select className="ctf-in" value={f.billingPeriod} onChange={(e) => set('billingPeriod', e.target.value as BillingPeriod)}>
                {BILLING.map((b) => <option key={b.v} value={b.v}>{b.l}</option>)}
              </select>
            </div>
            <div className="ctf-f">
              <label className="ctf-l">Durée (mois)</label>
              <input className="ctf-in" inputMode="numeric" value={f.durationMonths} onChange={(e) => set('durationMonths', e.target.value.replace(/\D/g, ''))} />
              <div className="ctf-chips">
                {['6', '12', '24', '36'].map((m) => (
                  <button type="button" key={m} className={`ctf-chip${f.durationMonths === m ? ' on' : ''}`} onClick={() => set('durationMonths', m)}>{m} mois</button>
                ))}
              </div>
            </div>
            <label className="ctf-sw">
              <input type="checkbox" checked={f.autoRenew} onChange={(e) => set('autoRenew', e.target.checked)} />
              <span>Reconduction tacite à chaque échéance</span>
            </label>
            <div className="ctf-f">
              <label className="ctf-l">Préavis de dénonciation (jours)</label>
              <input className="ctf-in" inputMode="numeric" value={f.noticeDays} onChange={(e) => set('noticeDays', e.target.value.replace(/\D/g, ''))} />
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="ctf-sep">Achat</div>
          <div className="ctf-grid two">
            <div className="ctf-f">
              <label className="ctf-l">Support inclus (mois)</label>
              <input className="ctf-in" inputMode="numeric" value={f.supportMonths} onChange={(e) => set('supportMonths', e.target.value.replace(/\D/g, ''))} />
              <span className="ctf-h">Maintenance et support compris dans le prix.</span>
            </div>
            <div className="ctf-f">
              <label className="ctf-l">Maintenance annuelle ensuite (facultatif)</label>
              <input className="ctf-in" inputMode="decimal" value={f.maintenanceAmount} onChange={(e) => set('maintenanceAmount', e.target.value)} placeholder="Laisser vide si non prévue" />
            </div>
          </div>
        </>
      )}

      <div className="ctf-sep">Paiement</div>
      <div className="ctf-grid two">
        <div className="ctf-f">
          <label className="ctf-l">{isRental ? 'Dépôt de garantie' : 'Acompte à la signature'} (facultatif)</label>
          <input className="ctf-in" inputMode="decimal" value={f.depositAmount} onChange={(e) => set('depositAmount', e.target.value)} placeholder="0" />
        </div>
        <div className="ctf-f">
          <label className="ctf-l">Date de début</label>
          <input className="ctf-in" type="date" value={f.startDate} onChange={(e) => set('startDate', e.target.value)} />
        </div>
        <div className="ctf-f">
          <label className="ctf-l">Délai de paiement (jours)</label>
          <input className="ctf-in" inputMode="numeric" value={f.paymentTermDays} onChange={(e) => set('paymentTermDays', e.target.value.replace(/\D/g, ''))} />
        </div>
        <div className="ctf-f">
          <label className="ctf-l">Moyen de paiement</label>
          <input className="ctf-in" list="ctf-pay" value={f.paymentMethod} onChange={(e) => set('paymentMethod', e.target.value)} placeholder="Virement, Mobile Money…" />
          <datalist id="ctf-pay">
            <option value="Virement bancaire" /><option value="Mobile Money (Orange Money, MTN…)" /><option value="Espèces contre reçu" /><option value="Carte bancaire" /><option value="Chèque" />
          </datalist>
        </div>
        <div className="ctf-f">
          <label className="ctf-l">Taxes</label>
          <select className="ctf-in" value={f.taxMode} onChange={(e) => set('taxMode', e.target.value as TaxMode)}>
            {TAX.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}
          </select>
        </div>
        <div className="ctf-f">
          <label className="ctf-l">Pénalités de retard (% par an)</label>
          <input className="ctf-in" inputMode="decimal" value={f.latePenaltyPercent} onChange={(e) => set('latePenaltyPercent', e.target.value)} />
        </div>
        <div className="ctf-f">
          <label className="ctf-l">Commission de plateforme % (facultatif)</label>
          <input className="ctf-in" inputMode="decimal" value={f.commissionPercent} onChange={(e) => set('commissionPercent', e.target.value)} placeholder="Ex : 2,5" />
        </div>
        <div className="ctf-f">
          <label className="ctf-l">Délai pour signer (jours)</label>
          <input className="ctf-in" inputMode="numeric" value={f.signatureDeadlineDays} onChange={(e) => set('signatureDeadlineDays', e.target.value.replace(/\D/g, ''))} />
        </div>
      </div>

      <div className="ctf-sep">Le client</div>
      <div className="ctf-grid two">
        <div className="ctf-f">
          <label className="ctf-l">Forme juridique</label>
          <input className="ctf-in" list="ctf-forme" value={f.clientLegalForm} onChange={(e) => set('clientLegalForm', e.target.value)} />
          <datalist id="ctf-forme">
            <option value="Association" /><option value="Association loi 1901" /><option value="ONG" /><option value="Fondation" /><option value="Coopérative" /><option value="Association de fait" />
          </datalist>
        </div>
        <div className="ctf-f">
          <label className="ctf-l">Fonction du signataire</label>
          <input className="ctf-in" list="ctf-fonction" value={f.clientRepresentativeTitle} onChange={(e) => set('clientRepresentativeTitle', e.target.value)} />
          <datalist id="ctf-fonction">
            <option value="Président(e)" /><option value="Gérant(e)" /><option value="Secrétaire général(e)" /><option value="Trésorier(ère)" /><option value="Directeur(trice)" />
          </datalist>
        </div>
      </div>

      <div className="ctf-sep">Clauses particulières</div>
      <div className="ctf-f">
        <textarea className="ctf-in" maxLength={4000} value={f.specialConditions} onChange={(e) => set('specialConditions', e.target.value)} placeholder="Ex : période d'essai de 30 jours, formation incluse, remise accordée…" />
        <span className="ctf-h">{f.specialConditions.length}/4000 — ce texte est reproduit tel quel dans les Conditions Particulières (Annexe 1).</span>
      </div>

      {total !== null && (
        <div className="ctf-recap">
          <div><small>{isRental ? 'Total sur la durée initiale' : "Prix d'achat"}</small><b>{money(total, f.currency)}</b></div>
          {isRental && periodic && <div><small>Par période</small><b>{money(toNum(f.amount) ?? 0, f.currency)}</b></div>}
          {f.depositAmount && toNum(f.depositAmount) ? <div><small>{isRental ? 'Dépôt de garantie' : 'Acompte'}</small><b>{money(toNum(f.depositAmount) ?? 0, f.currency)}</b></div> : null}
        </div>
      )}
    </div>
  );
}
