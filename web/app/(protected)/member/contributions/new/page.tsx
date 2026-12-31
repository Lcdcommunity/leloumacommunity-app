// web/app/(protected)/member/contributions/new/page.tsx
// v1.3 — 🔥 CORRIGÉ : le mois de référence choisi n'était pas envoyé au serveur ; ajout du rattrapage facultatif.
//
// v1.2 — 🔥 CORRIGÉ (retard de cotisation) : lit `stats.memberSinceMonth/Year` (mois de création du compte) et le passe
//   au formulaire, qui ne propose plus aucun mois antérieur (un versement « janvier » pour un compte de juin ne couvrait
//   rien d'utile et laissait le membre en retard).
//
// 🌙 MODE SOMBRE (correctif) : fonds clairs oubliés (dégradés, rgba quasi blancs, palettes locales) convertis en variables --bg-*/--bgc-* (palette dans app/theme-dark.css). Mode clair strictement identique.
//
// v1.1 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '../../../../../components/layout/AppShell';
import { ContributionCreateForm } from '../../../../../components/member/ContributionCreateForm';
import { api } from '../../../../../lib/api-client';

type SupportedCurrency = 'GNF' | 'EUR' | 'USD' | 'XOF' | 'GBP' | 'CAD' | 'CHF' | '';

type ContributionFormData = {
  amount: number;
  currency: SupportedCurrency;
  method: string;
  depositedAt?: string;
  note?: string;
  purpose?: string;
  receiptFileAssetId?: string;
  targetMemberId?: string;
  monthReference?: number;
  yearReference?: number;
  coversPriorMonths?: boolean;
};

export default function MemberNewContributionPage() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isBootLoading, setIsBootLoading] = useState(true);
  const [pricingMap, setPricingMap] = useState<Record<string, { monthlyQuota: number; membershipCard: number }>>({});
  const [selfCurrency, setSelfCurrency] = useState<string>('');
  const [lateMonths, setLateMonths] = useState<number | undefined>(undefined);
  // Plus ancien mois impayé du membre connecté — pré-remplit "Mois de
  // référence" dessus au lieu du mois courant (cf. cas Thierno : payer une
  // année pleine à partir d'aujourd'hui ne couvrait pas les mois déjà dus
  // avant). Sert aussi de plafond côté ContributionCreateForm désormais.
  const [defaultMonthReference, setDefaultMonthReference] = useState<number | undefined>(undefined);
  const [defaultYearReference, setDefaultYearReference] = useState<number | undefined>(undefined);
  // Mois de création du compte = premier mois proposé dans « Mois de référence » (aucun mois avant n'est dû).
  const [minMonthReference, setMinMonthReference] = useState<number | undefined>(undefined);
  const [minYearReference, setMinYearReference] = useState<number | undefined>(undefined);
  const [success, setSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [currencyWarning, setCurrencyWarning] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    async function bootstrap() {
      try {
        const [allPricing, dashboard] = await Promise.all([
          api.getAssociationPricing().catch(() => ({} as Record<string, { monthlyQuota: number; membershipCard: number }>)),
          api.dashboardMember().catch(() => null),
        ]);

        if (!mounted) return;

        setPricingMap(allPricing);

        if (dashboard?.stats?.lateMonths !== undefined) {
          setLateMonths(dashboard.stats.lateMonths);
        }

        // Plus ancien mois impayé — si le membre a un trou connu, on
        // pré-remplit "Mois de référence" dessus (sinon le champ retombe sur
        // le mois courant côté ContributionCreateForm).
        const stats = dashboard?.stats as
          | {
              earliestUnpaidMonth?: number | null;
              earliestUnpaidYear?: number | null;
              memberSinceMonth?: number | null;
              memberSinceYear?: number | null;
            }
          | undefined;
        if (stats?.memberSinceMonth && stats?.memberSinceYear) {
          setMinMonthReference(stats.memberSinceMonth);
          setMinYearReference(stats.memberSinceYear);
        }
        if (stats?.earliestUnpaidMonth && stats?.earliestUnpaidYear) {
          setDefaultMonthReference(stats.earliestUnpaidMonth);
          setDefaultYearReference(stats.earliestUnpaidYear);
        }

        // Devise : stats.currency (source de vérité backend) en priorité,
        // repli sur l'antenne unique, sinon avertissement explicite plutôt
        // qu'un bouton mort en silence.
        const antennaBalances = dashboard?.antennaBalances ?? [];

        let resolvedCurrency: string | undefined = dashboard?.stats?.currency;

        if (!resolvedCurrency && antennaBalances.length === 1) {
          resolvedCurrency = antennaBalances[0].currency;
        }

        if (resolvedCurrency) {
          setSelfCurrency(resolvedCurrency);
        } else {
          console.warn('[contributions/new] Devise introuvable au bootstrap', {
            statsCurrency: dashboard?.stats?.currency,
            antennaBalances,
          });
          setCurrencyWarning(
            "Impossible de déterminer votre devise de cotisation. Contactez votre administrateur — le bouton de soumission restera désactivé tant que ce n'est pas corrigé.",
          );
        }
      } catch (error) {
        console.error('Erreur récupération infos:', error);
      } finally {
        if (mounted) setIsBootLoading(false);
      }
    }

    void bootstrap();

    return () => {
      mounted = false;
    };
  }, []);

  const handleSubmit = async (values: ContributionFormData) => {
    setIsSubmitting(true);
    setErrorMsg(null);

    if (!values.currency) {
      setErrorMsg("Devise introuvable pour ce versement. Réessayez ou contactez votre administrateur.");
      setIsSubmitting(false);
      return;
    }

    try {
      await api.createContributionMember({
        amount: values.amount,
        currency: values.currency as 'GNF' | 'EUR' | 'USD' | 'XOF' | 'GBP' | 'CAD' | 'CHF',
        method: values.method,
        depositedAt: values.depositedAt,
        note: values.note,
        purpose: values.purpose,
        receiptFileAssetId: values.receiptFileAssetId ?? null,
        targetMemberId: values.targetMemberId,
        monthReference: values.monthReference,
        yearReference: values.yearReference,
        // Envoyé seulement quand le rattrapage est demandé.
        ...(values.coversPriorMonths ? { coversPriorMonths: true } : {}),
      });

      setSuccess(true);
      setTimeout(() => router.push('/member/contributions/history'), 1800);
    } catch (error) {
      console.error('Erreur dépôt:', error);
      setErrorMsg(
        error instanceof Error
          ? error.message
          : "Une erreur inattendue s'est produite. Veuillez réessayer.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AppShell title="Faire un dépôt">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600&family=DM+Sans:wght@300;400;500;600&display=swap');

        .nc-wrap {
          font-family: 'DM Sans', sans-serif;
          padding: clamp(1.25rem, 3vw, 2rem);
          max-width: 900px; margin: 0 auto;
        }
        .nc-header {
          margin-bottom: 1.75rem;
          opacity: 0; transform: translateY(10px);
          animation: ncin 0.5s 0.04s cubic-bezier(.22,1,.36,1) forwards;
        }
        .nc-eyebrow {
          font-size: 0.67rem; font-weight: 700; letter-spacing: 0.12em;
          text-transform: uppercase; color: var(--fg-2563eb, #2563EB); margin-bottom: 0.35rem;
          display: flex; align-items: center; gap: 0.4rem;
        }
        .nc-eyebrow-dot { width: 6px; height: 6px; background: #3B82F6; border-radius: 50%; animation: ncpulse 2s ease-in-out infinite; }
        @keyframes ncpulse { 0%,100%{opacity:1;} 50%{opacity:.3;} }
        .nc-title {
          font-family: 'Cormorant Garamond', serif;
          font-size: clamp(1.5rem, 3vw, 1.9rem);
          font-weight: 500; color: var(--fg-111827, #111827);
          letter-spacing: -0.02em; line-height: 1.15;
        }
        .nc-title span {
          background: linear-gradient(135deg, #1D4ED8, #3B82F6);
          -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text;
        }

        .nc-grid {
          display: grid; grid-template-columns: 1fr 380px; gap: 1.25rem;
          align-items: start;
        }
        @media (max-width: 820px) { .nc-grid { grid-template-columns: 1fr; } }

        .nc-panel {
          background: rgb(var(--bgc-253-253-255, 253 253 255) / 0.9);
          backdrop-filter: blur(12px);
          border-radius: 20px;
          border: 1px solid rgba(37,99,235,0.10);
          box-shadow: 0 2px 12px rgba(37,99,235,0.06), 0 0 0 1px rgba(255,255,255,0.8) inset;
          overflow: hidden;
          opacity: 0; animation: ncin 0.5s 0.1s cubic-bezier(.22,1,.36,1) forwards;
        }
        .nc-panel-head {
          padding: 1.1rem 1.4rem;
          border-bottom: 1px solid rgba(37,99,235,0.08);
          display: flex; align-items: center; gap: 0.5rem;
        }
        .nc-panel-ico {
          width: 28px; height: 28px; background: var(--bg-eff6ff, #EFF6FF);
          border-radius: 8px; display: flex; align-items: center; justify-content: center; color: var(--fg-2563eb, #2563EB);
        }
        .nc-panel-title {
          font-size: 0.75rem; font-weight: 700;
          letter-spacing: 0.08em; text-transform: uppercase; color: var(--fg-374151, #374151);
        }
        .nc-panel-body { padding: 1.4rem; }

        .nc-info {
          display: flex; flex-direction: column; gap: 0.85rem;
          opacity: 0; animation: ncin 0.5s 0.18s cubic-bezier(.22,1,.36,1) forwards;
        }

        .nc-info-card {
          background: rgb(var(--bgc-253-253-255, 253 253 255) / 0.9);
          backdrop-filter: blur(12px);
          border-radius: 16px;
          border: 1px solid rgba(37,99,235,0.09);
          box-shadow: 0 2px 10px rgba(37,99,235,0.04), 0 0 0 1px rgba(255,255,255,0.8) inset;
          padding: 1.1rem 1.2rem;
        }
        .nc-info-title {
          font-size: 0.72rem; font-weight: 700;
          letter-spacing: 0.08em; text-transform: uppercase;
          color: var(--fg-374151, #374151); margin-bottom: 0.9rem;
          display: flex; align-items: center; gap: 0.4rem;
        }
        .nc-info-ico {
          width: 22px; height: 22px; border-radius: 6px;
          display: flex; align-items: center; justify-content: center;
        }

        .nc-step {
          display: flex; gap: 0.65rem; align-items: flex-start;
          padding: 0.6rem 0; border-bottom: 1px solid rgba(37,99,235,0.06);
        }
        .nc-step:last-child { border-bottom: none; padding-bottom: 0; }
        .nc-step-num {
          width: 22px; height: 22px; border-radius: 50%; flex-shrink: 0;
          background: var(--bg-eff6ff, #EFF6FF); border: 1.5px solid var(--bd-bfdbfe, #BFDBFE);
          display: flex; align-items: center; justify-content: center;
          font-size: 0.62rem; font-weight: 700; color: var(--fg-2563eb, #2563EB);
          margin-top: 1px;
        }
        .nc-step-text { font-size: 0.78rem; color: var(--fg-374151, #374151); line-height: 1.55; }
        .nc-step-text strong { color: var(--fg-111827, #111827); }

        .nc-notice {
          background: var(--bg-fffbeb, #FFFBEB); border: 1px solid var(--bd-fde68a, #FDE68A);
          border-radius: 12px; padding: 0.85rem 1rem;
          display: flex; gap: 0.6rem; align-items: flex-start;
        }
        .nc-notice p { font-size: 0.76rem; color: var(--fg-78350f, #78350F); line-height: 1.55; }

        .nc-error-box {
          background: var(--bg-fef2f2, #FEF2F2);
          border: 1px solid var(--bd-fecaca, #FECACA);
          border-radius: 12px;
          padding: 1rem;
          margin-bottom: 1.5rem;
          display: flex;
          align-items: center;
          gap: 0.75rem;
          color: var(--fg-b91c1c, #B91C1C);
          font-size: 0.85rem;
          line-height: 1.4;
        }

        .nc-loader {
          display: flex;
          align-items: center;
          justify-content: center;
          min-height: 240px;
          gap: 0.75rem;
          color: var(--fg-6b7280, #6B7280);
          font-size: 0.84rem;
          font-weight: 700;
        }
        .nc-ring {
          width: 24px;
          height: 24px;
          border: 2.5px solid rgba(37,99,235,0.12);
          border-top-color: #2563EB;
          border-radius: 50%;
          animation: ncspin 0.8s linear infinite;
        }
        @keyframes ncspin { to { transform: rotate(360deg); } }

        .nc-success {
          display: flex; flex-direction: column;
          align-items: center; justify-content: center;
          padding: 2rem; gap: 0.85rem; text-align: center;
        }
        .nc-success-icon {
          width: 56px; height: 56px; border-radius: 50%;
          background: linear-gradient(135deg, var(--bg-dcfce7, #DCFCE7), var(--bg-bbf7d0, #BBF7D0));
          display: flex; align-items: center; justify-content: center;
          box-shadow: 0 0 0 8px rgba(5,150,105,0.08);
          animation: ncpop 0.5s cubic-bezier(.22,1,.36,1);
        }
        @keyframes ncpop { from{opacity:0;transform:scale(.5);} to{opacity:1;transform:scale(1);} }
        .nc-success-title { font-family: 'Cormorant Garamond', serif; font-size: 1.35rem; color: var(--fg-111827, #111827); font-weight: 500; }
        .nc-success-sub { font-size: 0.8rem; color: var(--fg-6b7280, #6B7280); line-height: 1.6; }

        @keyframes ncin { to{opacity:1;transform:translateY(0);} }
      `}</style>

      <div className="nc-wrap">
        <div className="nc-header">
          <div className="nc-eyebrow">
            <div className="nc-eyebrow-dot" />Espace membre
          </div>
          <h1 className="nc-title">Déclarer un <span>versement</span></h1>
        </div>

        <div className="nc-grid">
          <div className="nc-panel">
            <div className="nc-panel-head">
              <div className="nc-panel-ico">
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <span className="nc-panel-title">Nouveau dépôt</span>
            </div>

            <div className="nc-panel-body">
              {isBootLoading ? (
                <div className="nc-loader">
                  <div className="nc-ring" />
                  Chargement...
                </div>
              ) : success ? (
                <div className="nc-success">
                  <div className="nc-success-icon">
                    <svg width="26" height="26" fill="none" viewBox="0 0 24 24" stroke="var(--fg-059669, #059669)" strokeWidth="2.2">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </div>
                  <p className="nc-success-title">Versement enregistré !</p>
                  <p className="nc-success-sub">
                    Votre dépôt est en attente de validation
                    <br />
                    par l&apos;administrateur de votre antenne.
                  </p>
                </div>
              ) : (
                <>
                  {currencyWarning && (
                    <div className="nc-error-box">
                      <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      {currencyWarning}
                    </div>
                  )}
                  {errorMsg && (
                    <div className="nc-error-box">
                      <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      {errorMsg}
                    </div>
                  )}

                  <ContributionCreateForm
                    onSubmit={handleSubmit}
                    isSubmitting={isSubmitting}
                    pricingMap={pricingMap}
                    selfCurrency={selfCurrency}
                    lateMonths={lateMonths}
                    defaultMonthReference={defaultMonthReference}
                    defaultYearReference={defaultYearReference}
                    minMonthReference={minMonthReference}
                    minYearReference={minYearReference}
                  />
                </>
              )}
            </div>
          </div>

          <div className="nc-info">
            <div className="nc-info-card">
              <div className="nc-info-title">
                <div className="nc-info-ico" style={{ background: 'var(--bg-eff6ff, #EFF6FF)', color: 'var(--fg-2563eb, #2563EB)' }}>
                  <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                Comment ça marche
              </div>

              {[
                { n: '1', text: <>Remplissez le formulaire avec le <strong>motif</strong>, le <strong>montant</strong> et la <strong>méthode de paiement</strong>.</> },
                { n: '2', text: <>Le mode &quot;Carte Bancaire&quot; permet un paiement en ligne rapide et sécurisé.</> },
                { n: '3', text: <>Votre dépôt est enregistré au statut <strong>En attente</strong>.</> },
                { n: '4', text: <>L&apos;administrateur de votre antenne <strong>valide ou rejette</strong> la cotisation après vérification.</> },
              ].map((s) => (
                <div key={s.n} className="nc-step">
                  <div className="nc-step-num">{s.n}</div>
                  <p className="nc-step-text">{s.text}</p>
                </div>
              ))}
            </div>

            <div className="nc-notice">
              <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="var(--fg-d97706, #D97706)" strokeWidth="1.8" style={{ flexShrink: 0, marginTop: 1 }}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <p>
                Le dépôt manuel est une <strong>déclaration</strong>. La cotisation est validée uniquement après confirmation de réception par votre administrateur.
              </p>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}