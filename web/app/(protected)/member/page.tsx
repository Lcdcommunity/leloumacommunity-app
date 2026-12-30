//web/app/(protected)/member/page.tsx
//
// v1.8 — 🆕 AJOUT : <ElectionHomeBanner /> en tête : candidatures ouvertes et annonce des résultats des élections.
//
// v1.7 — 🆕 AJOUT : <ProfileCompletionBanner /> sous le message de relance : à chaque connexion, tant qu'il manque une
//   information indispensable à la carte de membre, une alerte invite à compléter le profil (clic → /member/profile).
//   Composant isolé, invisible quand le profil est complet.
//
// v1.6 — 🔥 REFONTE DES PHOTOS DE PROJETS : nouvelle vitrine (grande photo, plein écran, journal d'avancement,
//   « Avant / Après »), bouton « Voir le projet » relié à la fiche. Toutes les informations des photos sont désormais
//   transmises (légende, type). 🔧 CORRIGÉ : un projet « Suspendu », « À valider » ou « Vote des membres » s'affichait
//   « Brouillon » dans la fiche (statuts manquants).
//
// v1.5 — 🆕 AJOUT : <PushOptInCard /> sous le message de relance : invite le membre à ACTIVER les notifications de son
//   téléphone (sans abonnement, aucun push ne peut arriver). Disparaît dès que l'appareil est abonné.
//
// v1.4 — 🆕 AJOUT (relances de retard) : <LateReminderBanner /> en PREMIÈRE ligne de l'accueil (message de l'association
//   aux membres en retard de cotisation : « … a besoin de vous ! »). Composant isolé, invisible si le membre est à jour.
//
// v1.3 — 🔧 CORRIGÉ (mobile) : « Mes cotisations récentes » était coupé à droite (colonne Statut tronquée : « Val… »).
//   Cause : le panneau masque tout débordement (overflow-x:hidden) et le tableau, trop large (badge motif en
//   nowrap + montant + statut), dépassait. Correctif : tableau à colonnes fixes sur mobile (Motif 42 % / Montant 27 % /
//   Statut 31 %), badge motif tronqué avec « … » si trop long, marges et tailles resserrées, et défilement horizontal
//   de secours (overflow-x:auto) sur les panneaux. Mode clair/sombre et affichage ordinateur inchangés.
//
// 🌙 MODE SOMBRE (correctif) : fonds clairs oubliés (dégradés, rgba quasi blancs, palettes locales) convertis en variables --bg-*/--bgc-* (palette dans app/theme-dark.css). Mode clair strictement identique.
//
// 🌍 LANGUES : dates et montants formatés dans la langue active (appLocale()) au lieu de 'fr-FR' en dur.
//
// v1.2 — 🔥 CORRIGÉ : le pop-up « Solde de l'association » affiche un solde PAR DEVISE (plus de
//   mélange GNF/EUR/XOF additionné en euros) et la vraie date de dernière mise à jour.
//
// v1.1 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
'use client';

import { appLocale } from '../../../lib/languages';
import { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '../../../components/layout/AppShell';
import { MemberStatusBanner } from '../../../components/member/MemberStatusBanner';
import { VirtualCardWidget } from '../../../components/member/VirtualCardWidget';
import { DashboardCarousel, CarouselProject, CarouselEvent, CarouselPhoto } from '../../../components/member/DashboardCarousel';
import { dashboardStatusStyle, pickProjectMedia } from '../../../lib/project-showcase';
import { PendingActionsAlertBar, PendingActionItem } from '../../../components/admin/PendingActionsAlertBar';
import { api } from '../../../lib/api-client';
import type { MemberPendingActionsSummary } from '../../../lib/api-client';
import { formatCurrency, formatDate } from '../../../lib/format';
import type { UserSummary } from '../../../types/user';
import type { Contribution } from '../../../types/contribution';
import type { Project } from '../../../types/project';
import type { ContentPost } from '../../../types/content';
import { WelcomePopup } from '../../../components/member/WelcomePopup';
import { ElectionHomeBanner } from '../../../components/candidacies/ElectionHomeBanner';
import { LateReminderBanner } from '../../../components/late-reminders/LateReminderBanner';
import { PushOptInCard } from '../../../components/late-reminders/PushOptInCard';
import { ProfileCompletionBanner } from '../../../components/profile-completion/ProfileCompletionBanner';

// ─── Types ───────────────────────────────────────────────────────────────────

interface ApiFileAttachment {
  file?: { url?: string | null } | null;
}

type RawApiProject = Omit<Project, 'updatedAt'> & {
  updatedAt?: string | null;
  budgetPlanned?: number | null;
  budgetAmount?: number | null;
  budgetSpent?: number | null;
  amountSpent?: number | null;
  endsAt?: string | null;
  attachments?: ApiFileAttachment[] | null;
};

type ExtendedCarouselProject = CarouselProject & {
  updatedAt?: string | Date | null;
  endsAt?: string | Date | null;
  budgetPlanned?: number | null;
  budgetAmount?: number | null;
  budgetSpent?: number | null;
  amountSpent?: number | null;
};

type DashboardData = {
  stats: {
    myTotalContributions?: number;
    activeProjects?: number;
    myContributionsTotal?: number;
    myContributionsValidatedTotal?: number;
    myPendingContributionsCount?: number;
    associationTotalBalance?: number;
    lateMonths?: number;
    myLastContributionAt?: string | null;
    currency?: string;
    // ── AJOUTÉ : harmonisation avec les dashboards admin/super-admin ──
    members?: number;
    antennas?: number;
  };
  me: UserSummary;
  virtualCard?: {
    cardNumber: string;
    isLocked: boolean;
    expiresAt: string | null;
    qrToken: string;
    antennaName: string;
    user: {
      firstName: string;
      lastName: string;
      birthDate?: string | null;
      placeOfBirth?: string | null;
      country?: string | null;
      city?: string | null;
      profilePhotoUrl?: string | null;
      function?: string | null;
      professionalStatus?: string | null;
      originVillage?: string | null;
    };
  } | null;
  recentContributions: Contribution[];
  projectsInProgress: ExtendedCarouselProject[];
  latestContents: ContentPost[];
  upcomingEvents?: CarouselEvent[];
  lateMembersPreview: Array<{ id: string; firstName: string; lastName: string; lateMonths?: number }>;
  antennaBalances?: Array<{ id: string; name: string; balance: number; currency: string }>;
};

type BalanceSummary = {
  associationId: string;
  associationName: string;
  totalValidatedContributionsAmount: number;
  currency: string;
  lastUpdatedAt?: string | null;
  currencies?: Array<{ currency: string; contributions: number; expenses: number; balance: number }>;
};

// monthReference et yearReference sont exposés pour la détection correcte des états
type ExtendedContribution = Contribution & {
  purpose?: string | null;
  currency?: string;
  method?: string | null;
  validatedAt?: string | null;
  note?: string | null;
  depositedAt?: string | null;
  monthReference?: number | null;
  yearReference?: number | null;
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getStatusConfig(status: string) {
  const map: Record<string, { label: string; color: string; bg: string; border: string }> = {
    VALIDATED:          { label: 'Validée',    color: '#059669', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)' },
    PENDING:            { label: 'En attente', color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
    PENDING_VALIDATION: { label: 'En attente', color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
    REJECTED:           { label: 'Rejetée',    color: '#DC2626', bg: 'var(--bg-fef2f2, #FEF2F2)', border: 'var(--bd-fecaca, #FECACA)' },
    CANCELLED:          { label: 'Annulée',    color: '#6B7280', bg: 'var(--bg-f3f4f6, #F3F4F6)', border: 'var(--bd-e5e7eb, #E5E7EB)' },
    IN_PROGRESS:        { label: 'En cours',   color: '#2563EB', bg: 'var(--bg-eff6ff, #EFF6FF)', border: 'var(--bd-bfdbfe, #BFDBFE)' },
    PUBLISHED:          { label: 'Publié',     color: '#059669', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)' },
    DRAFT:              { label: 'Brouillon',  color: 'var(--fg-4b5563, #4B5563)', bg: 'var(--bg-f3f4f6, #F3F4F6)', border: 'var(--bd-e5e7eb, #E5E7EB)' },
    APPROVED:           { label: 'Approuvé',   color: '#059669', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)' },
    COMPLETED:          { label: 'Terminé',    color: 'var(--fg-4b5563, #4B5563)', bg: 'var(--bg-f3f4f6, #F3F4F6)', border: 'var(--bd-e5e7eb, #E5E7EB)' },
    UNDER_REVIEW:       { label: 'À valider',        color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
    MEMBER_APPROVAL_PENDING: { label: 'Vote des membres', color: '#2563EB', bg: 'var(--bg-eff6ff, #EFF6FF)', border: 'var(--bd-bfdbfe, #BFDBFE)' },
    ON_HOLD:            { label: 'Suspendu',         color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
    PROPOSED:           { label: 'Proposé',    color: '#6B7280', bg: 'var(--bg-f3f4f6, #F3F4F6)', border: 'var(--bd-e5e7eb, #E5E7EB)' },
  };
  return map[status] ?? { label: status, color: 'var(--fg-4b5563, #4B5563)', bg: 'var(--bg-f3f4f6, #F3F4F6)', border: 'var(--bd-e5e7eb, #E5E7EB)' };
}

function getPurposeConfig(purpose?: string | null) {
  const map: Record<string, { label: string; icon: string; color: string; bg: string }> = {
    REGULAR_QUOTA:   { label: 'Cotisation',   icon: '📅', color: '#059669', bg: 'var(--bg-ecfdf5, #ECFDF5)' },
    MEMBERSHIP_CARD: { label: 'Carte membre', icon: '💳', color: '#2563EB', bg: 'var(--bg-eff6ff, #EFF6FF)' },
    DONATION:        { label: 'Don libre',    icon: '🤝', color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)' },
    // ── CORRIGÉ : 'LATE_QUOTA' était utilisé dans hasPendingContribution
    //   plus bas mais absent de cette table — les cotisations de retard
    //   retombaient donc sur le badge générique "Cotisation" par défaut.
    LATE_QUOTA:      { label: 'Cotisation en retard', icon: '⏰', color: '#DC2626', bg: 'var(--bg-fef2f2, #FEF2F2)' },
  };
  return purpose ? (map[purpose] ?? null) : null;
}

function getMethodLabel(method?: string | null) {
  const map: Record<string, string> = {
    CASH: 'Espèces', BANK_TRANSFER: 'Virement bancaire', MOBILE_MONEY: 'Mobile Money',
  };
  return method ? (map[method] ?? method) : '—';
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const s = getStatusConfig(status);
  return (
    <span className="mb-status-badge" style={{ color: s.color, background: s.bg, border: `1px solid ${s.border}` }}>
      <span className="mb-status-dot" style={{ background: s.color }} />
      {s.label}
    </span>
  );
}

function EmptyRow({ cols, label }: { cols: number; label: string }) {
  return (
    <tr>
      <td colSpan={cols} style={{ textAlign: 'center', padding: '1.75rem 1rem', color: 'var(--fg-6b7280, #6B7280)', fontSize: '0.8rem', fontWeight: 500 }}>
        {label}
      </td>
    </tr>
  );
}

// ─── Contribution Detail Modal ───────────────────────────────────────────────

function ContributionDetailModal({
  item,
  currency,
  onClose,
}: {
  item: ExtendedContribution;
  currency: string;
  onClose: () => void;
}) {
  const purposeCfg = getPurposeConfig(item.purpose);
  const statusCfg = getStatusConfig(item.status);

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 300,
        background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '1.25rem', animation: 'mbin2 0.2s ease',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%', maxWidth: 420,
          background: 'var(--bg-ffffff, #fff)', borderRadius: 22,
          padding: '0 0 1.5rem', maxHeight: '88vh', overflowY: 'auto',
          boxShadow: '0 24px 60px rgba(0,0,0,0.18)',
          animation: 'mbscale2 0.28s cubic-bezier(.22,1,.36,1)',
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ padding: '1rem 1.25rem 0.75rem', borderBottom: '1px solid var(--bd-f3f4f6, #F3F4F6)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '1.25rem', fontWeight: 500, color: 'var(--fg-111827, #111827)' }}>
            Détail du versement
          </span>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--bg-f3f4f6, #F3F4F6)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg-6b7280, #6B7280)' }}>
            <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>

        <div style={{ padding: '1.25rem 1.25rem 0', display: 'flex', alignItems: 'baseline', gap: '0.65rem', flexWrap: 'wrap' }}>
          <span style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '2rem', fontWeight: 600, color: 'var(--fg-111827, #111827)' }}>
            {formatCurrency(item.amount, item.currency || currency)}
          </span>
          <StatusBadge status={item.status} />
        </div>

        <div style={{ padding: '0.5rem 1.25rem 0', display: 'flex', flexDirection: 'column' }}>
          {[
            purposeCfg && {
              label: 'Motif',
              content: (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', fontWeight: 600, padding: '0.25rem 0.65rem', borderRadius: 99, background: purposeCfg.bg, color: purposeCfg.color }}>
                  {purposeCfg.icon} {purposeCfg.label}
                </span>
              ),
            },
            { label: 'Méthode', content: <span style={{ fontSize: '0.83rem', color: 'var(--fg-1f2937, #1F2937)', fontWeight: 500 }}>{getMethodLabel(item.method)}</span> },
            { label: 'Date du dépôt', content: <span style={{ fontSize: '0.83rem', color: 'var(--fg-1f2937, #1F2937)', fontWeight: 500 }}>{formatDate(item.depositedAt || item.createdAt)}</span> },
            { label: 'Validation', content: <span style={{ fontSize: '0.83rem', fontWeight: 500, color: item.validatedAt ? 'var(--fg-1f2937, #1F2937)' : 'var(--fg-9ca3af, #9CA3AF)' }}>{item.validatedAt ? formatDate(item.validatedAt) : 'En attente'}</span> },
            item.note && {
              label: 'Commentaire',
              content: (
                <span style={{ fontSize: '0.8rem', color: 'var(--fg-374151, #374151)', fontStyle: 'italic', background: 'var(--bg-f9fafb, #F9FAFB)', border: '1px solid var(--bd-e5e7eb, #E5E7EB)', borderRadius: 10, padding: '0.5rem 0.75rem', display: 'block', lineHeight: 1.55, textAlign: 'left' }}>
                  &ldquo;{item.note}&rdquo;
                </span>
              ),
            },
            { label: 'Statut', content: <span style={{ fontSize: '0.83rem', fontWeight: 700, color: statusCfg.color }}>{statusCfg.label}</span> },
          ].filter(Boolean).map((row, i) => {
            const r = row as { label: string; content: React.ReactNode };
            return (
              <div key={i} style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', padding: '0.72rem 0', borderBottom: '1px solid var(--bd-f9fafb, #F9FAFB)', gap: '1rem' }}>
                <span style={{ fontSize: '0.71rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--fg-9ca3af, #9CA3AF)', flexShrink: 0, paddingTop: 2 }}>{r.label}</span>
                <div style={{ textAlign: 'right' }}>{r.content}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─── Modals Soldes & Association ─────────────────────────────────────────────

function CurrencyBalancesModal({
  currency, balances, onClose,
}: {
  currency: string;
  balances?: { id: string; name: string; balance: number; currency: string }[];
  onClose: () => void;
}) {
  const label = FIXED_CURRENCIES_MEMBER.find(c => c.cur === currency)?.label ?? `Soldes — ${currency}`;
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 400, background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.25rem' }} onClick={onClose}>
      <div style={{ width: '100%', maxWidth: 460, background: 'var(--bg-ffffff, #fff)', borderRadius: 22, padding: '1.5rem', maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 24px 60px rgba(0,0,0,0.18)' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
          <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '1.35rem', fontWeight: 700, color: 'var(--fg-111827, #111827)', margin: 0 }}>{label}</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--fg-9ca3af, #9CA3AF)' }}>
            <svg width="22" height="22" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          {!balances || balances.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--fg-9ca3af, #9CA3AF)', fontSize: '0.85rem' }}>
              <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>🏦</div>
              Aucune antenne n&apos;utilise cette devise pour le moment.
            </div>
          ) : balances.map(b => (
            <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.85rem 1rem', background: 'var(--bg-f9fafb, #F9FAFB)', borderRadius: 12, border: '1px solid var(--bd-f3f4f6, #F3F4F6)' }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--fg-374151, #374151)' }}>{b.name}</div>
              <div style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: '1rem', fontWeight: 800, color: 'var(--fg-2563eb, #2563EB)' }}>{formatCurrency(b.balance, b.currency)}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function BalanceModal({ summary, onClose }: { summary: BalanceSummary | null; onClose: () => void }) {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.25rem', animation: 'mbin2 0.2s ease' }} onClick={onClose}>
      <div style={{ width: '100%', maxWidth: 420, maxHeight: '90vh', overflowY: 'auto', background: 'var(--bg-ffffff, #fff)', borderRadius: 22, padding: '1.5rem', boxShadow: '0 24px 60px rgba(0,0,0,0.18)', animation: 'mbscale2 0.28s cubic-bezier(.22,1,.36,1)' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '1.4rem', fontWeight: 600, color: 'var(--fg-111827, #111827)', margin: 0 }}>Solde de l&apos;association</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--fg-9ca3af, #9CA3AF)' }}>
            <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
        {!summary ? (
          <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--fg-9ca3af, #9CA3AF)', fontSize: '0.85rem' }}>Données non disponibles</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {(summary.currencies && summary.currencies.length > 0
              ? summary.currencies
              : [{ currency: summary.currency, contributions: summary.totalValidatedContributionsAmount, expenses: 0, balance: summary.totalValidatedContributionsAmount }]
            ).map((c) => (
              <div key={c.currency} style={{ background: 'var(--bg-f0fdf4, #F0FDF4)', border: '1px solid var(--bd-bbf7d0, #BBF7D0)', borderRadius: 16, padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                <span style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--fg-059669, #059669)' }}>Solde disponible · {c.currency}</span>
                <span style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '2rem', fontWeight: 700, color: c.balance < 0 ? '#DC2626' : 'var(--fg-111827, #111827)', wordBreak: 'break-word' }}>{formatCurrency(c.balance, c.currency)}</span>
                <span style={{ fontSize: '0.74rem', color: 'var(--fg-6b7280, #6B7280)' }}>Cotisations validées : {formatCurrency(c.contributions, c.currency)} · Dépenses : {formatCurrency(c.expenses, c.currency)}</span>
              </div>
            ))}
            <span style={{ fontSize: '0.74rem', color: 'var(--fg-6b7280, #6B7280)', textAlign: 'center' }}>{summary.associationName}</span>
            {summary.lastUpdatedAt && (
              <p style={{ fontSize: '0.72rem', color: 'var(--fg-9ca3af, #9CA3AF)', textAlign: 'center', margin: 0 }}>Dernière mise à jour : {formatDate(summary.lastUpdatedAt)}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const FIXED_CURRENCIES_MEMBER = [
  { cur: 'GNF', label: 'Solde antennes (GNF)',   color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
  { cur: 'EUR', label: 'Solde antennes (Euro)',   color: '#2563EB', bg: 'var(--bg-eff6ff, #EFF6FF)', border: 'var(--bd-bfdbfe, #BFDBFE)' },
  { cur: 'USD', label: 'Solde antennes (Dollar)', color: '#059669', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)' },
  { cur: 'XOF', label: 'Solde antennes (XOF)',    color: '#7C3AED', bg: 'var(--bg-f5f3ff, #F5F3FF)', border: 'var(--bd-ddd6fe, #DDD6FE)' },
];

// ─── Modal Détail Projet ─────────────────────────────────────────────────────

function ProjectDetailModal({ project, onClose }: { project: ExtendedCarouselProject; onClose: () => void }) {
  const cfg = dashboardStatusStyle(project.status || 'DRAFT');
  const planned = project.budgetPlanned ?? project.budgetAmount ?? 0;
  const spent   = project.budgetSpent   ?? project.amountSpent  ?? 0;
  const pct     = planned > 0 ? Math.min((spent / planned) * 100, 100) : 0;
  const over    = spent > planned && planned > 0;

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.25rem' }} onClick={onClose}>
      <div style={{ width: '100%', maxWidth: 500, background: 'var(--bg-ffffff, #fff)', borderRadius: 24, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 32px 72px rgba(0,0,0,0.18)', animation: 'mbscale2 0.28s cubic-bezier(.22,1,.36,1)' }} onClick={e => e.stopPropagation()}>
        <div style={{ height: 4, background: cfg.bar, borderRadius: '24px 24px 0 0' }} />
        <div style={{ padding: '1.1rem 1.3rem 0.8rem', borderBottom: '1px solid var(--bd-f3f4f6, #F3F4F6)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.7rem' }}>
          <div style={{ flex: 1 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', fontSize: '0.62rem', fontWeight: 700, color: cfg.color, background: cfg.bg, border: `1px solid ${cfg.border}`, borderRadius: 99, padding: '0.18rem 0.5rem', marginBottom: '0.45rem' }}>
              <span style={{ width: 4, height: 4, borderRadius: '50%', background: cfg.color }} />{cfg.label}
            </span>
            <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '1.35rem', fontWeight: 600, color: 'var(--fg-111827, #111827)', margin: 0, lineHeight: 1.25 }}>{project.title}</h2>
          </div>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--bg-f3f4f6, #F3F4F6)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg-6b7280, #6B7280)', flexShrink: 0 }}>
            <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>

        <div style={{ padding: '0 1.3rem 1.5rem', overflowY: 'auto', maxHeight: 'calc(90vh - 110px)' }}>
          {project.description && (
            <div style={{ margin: '1rem 0 0', padding: '0.85rem 1rem', background: 'var(--bg-f8fafc, #F8FAFC)', borderRadius: 12, border: '1px solid var(--bd-e2e8f0, #E2E8F0)' }}>
              <div style={{ fontSize: '0.63rem', fontWeight: 800, color: 'var(--fg-9ca3af, #9CA3AF)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '0.4rem' }}>Description</div>
              <p style={{ fontSize: '0.83rem', color: 'var(--fg-374151, #374151)', lineHeight: 1.65, margin: 0 }}>{project.description}</p>
            </div>
          )}

          {planned > 0 && (
            <div style={{ marginTop: '0.65rem', background: 'var(--bg-f8fafc, #F8FAFC)', borderRadius: 12, padding: '0.85rem 1rem', border: '1px solid var(--bd-e2e8f0, #E2E8F0)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.45rem' }}>
                <span style={{ fontSize: '0.63rem', fontWeight: 800, color: 'var(--fg-9ca3af, #9CA3AF)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>Avancement budgétaire</span>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: over ? 'var(--fg-dc2626, #DC2626)' : pct > 80 ? 'var(--fg-d97706, #D97706)' : 'var(--fg-059669, #059669)' }}>{Math.round(pct)}%{over ? ' ⚠' : ''}</span>
              </div>
              <div style={{ height: 7, borderRadius: 99, background: 'var(--bg-e5e7eb, #E5E7EB)', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${pct}%`, borderRadius: 99, background: over ? 'linear-gradient(90deg,#F97316,#DC2626)' : pct > 80 ? 'var(--bg-f59e0b, #F59E0B)' : 'linear-gradient(90deg,#3B82F6,#6366F1)', transition: 'width 0.9s cubic-bezier(.22,1,.36,1)' }} />
              </div>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem', marginTop: '0.65rem' }}>
            <div style={{ background: 'var(--bg-f8fafc, #F8FAFC)', borderRadius: 12, padding: '0.8rem 0.9rem', border: '1px solid var(--bd-e2e8f0, #E2E8F0)' }}>
              <div style={{ fontSize: '0.63rem', fontWeight: 800, color: 'var(--fg-9ca3af, #9CA3AF)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '0.35rem' }}>Créé le</div>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--fg-374151, #374151)' }}>{formatDate(project.createdAt as string | Date)}</div>
            </div>
            <div style={{ background: 'var(--bg-f8fafc, #F8FAFC)', borderRadius: 12, padding: '0.8rem 0.9rem', border: '1px solid var(--bd-e2e8f0, #E2E8F0)' }}>
              <div style={{ fontSize: '0.63rem', fontWeight: 800, color: 'var(--fg-9ca3af, #9CA3AF)', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '0.35rem' }}>Mis à jour</div>
              <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--fg-374151, #374151)' }}>{formatDate((project.updatedAt || project.createdAt) as string | Date)}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Modal Détail Info/Actualité ─────────────────────────────────────────────

function ContentDetailModal({ content, onClose }: { content: ContentPost; onClose: () => void }) {
  const STATUS_CFG: Record<string, { label: string; color: string; bg: string; border: string }> = {
    PUBLISHED: { label: 'Publié',    color: '#059669', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)' },
    DRAFT:     { label: 'Brouillon', color: '#6B7280', bg: 'var(--bg-f3f4f6, #F3F4F6)', border: 'var(--bd-e5e7eb, #E5E7EB)' },
    ARCHIVED:  { label: 'Archivé',   color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
  };
  const cfg = STATUS_CFG[content.status] ?? STATUS_CFG['PUBLISHED'];

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.25rem' }} onClick={onClose}>
      <div style={{ width: '100%', maxWidth: 520, background: 'var(--bg-ffffff, #fff)', borderRadius: 24, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 32px 72px rgba(0,0,0,0.18)', animation: 'mbscale2 0.28s cubic-bezier(.22,1,.36,1)' }} onClick={e => e.stopPropagation()}>
        <div style={{ height: 4, background: 'linear-gradient(90deg,#059669,#10B981)', borderRadius: '24px 24px 0 0' }} />
        <div style={{ padding: '1.1rem 1.3rem 0.8rem', borderBottom: '1px solid var(--bd-f3f4f6, #F3F4F6)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.7rem' }}>
          <div style={{ flex: 1 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', fontSize: '0.62rem', fontWeight: 700, color: cfg.color, background: cfg.bg, border: `1px solid ${cfg.border}`, borderRadius: 99, padding: '0.18rem 0.5rem', marginBottom: '0.45rem' }}>
              <span style={{ width: 4, height: 4, borderRadius: '50%', background: cfg.color }} />{cfg.label}
            </span>
            <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '1.35rem', fontWeight: 600, color: 'var(--fg-111827, #111827)', margin: 0, lineHeight: 1.25 }}>{content.title}</h2>
            <div style={{ fontSize: '0.72rem', color: 'var(--fg-9ca3af, #9CA3AF)', fontWeight: 500, marginTop: '0.35rem' }}>Publié le {formatDate(content.createdAt)}</div>
          </div>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--bg-f3f4f6, #F3F4F6)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg-6b7280, #6B7280)', flexShrink: 0 }}>
            <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" d="M6 18L18 6M6 6l12 12"/></svg>
          </button>
        </div>
        <div style={{ padding: '1.1rem 1.3rem 1.5rem' }}>
          {content.body ? (
            <div style={{ fontSize: '0.88rem', color: 'var(--fg-374151, #374151)', lineHeight: 1.75, whiteSpace: 'pre-wrap', fontFamily: "'DM Sans', sans-serif" }}>{content.body}</div>
          ) : (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--fg-9ca3af, #9CA3AF)', fontSize: '0.85rem' }}><div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>📄</div>Aucun contenu disponible pour le moment.</div>
          )}
          {content.updatedAt && content.updatedAt !== content.createdAt && (
            <div style={{ marginTop: '1.5rem', paddingTop: '1rem', borderTop: '1px solid var(--bd-f3f4f6, #F3F4F6)', fontSize: '0.7rem', color: '#CBD5E1', textAlign: 'right' }}>Dernière mise à jour : {formatDate(content.updatedAt)}</div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main page ───────────────────────────────────────────────────────────────

export default function MemberHomePage() {
  const router = useRouter(); // 🔥 AJOUT : pour les redirections du bandeau "Actions requises"
  const [data, setData] = useState<DashboardData | null>(null);
  const [myContributions, setMyContributions] = useState<ExtendedContribution[]>([]);
  const [balanceSummary, setBalanceSummary] = useState<BalanceSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 🔒 CONSERVÉ TEL QUEL (comportement carte de l'ancien fichier) : la carte
  // membre reste cachée par défaut, révélée uniquement via le bouton flottant
  // "Ma carte" ci-dessous — jamais affichée automatiquement dans la page.
  const [isCardVisible, setIsCardVisible] = useState(false);
  const [showBalanceModal, setShowBalanceModal] = useState(false);
  const [selectedCurrency, setSelectedCurrency] = useState<string | null>(null);
  const [selectedProject, setSelectedProject] = useState<ExtendedCarouselProject | null>(null);
  const [selectedContent, setSelectedContent] = useState<ContentPost | null>(null);
  const [selectedContribution, setSelectedContribution] = useState<ExtendedContribution | null>(null);
  const [showWelcomePopup, setShowWelcomePopup] = useState(false);
  // 🔥 AJOUT : compteurs "actions requises" (bandeau respirant).
  const [pendingActions, setPendingActions] = useState<MemberPendingActionsSummary | null>(null);

  useEffect(() => {
    const fetchAll = async () => {
      try {
        const [dashRes, balanceRes, contribRes, projectsRes, contentsRes, lateRes, pendingActionsRes] = await Promise.allSettled([
          api.dashboardMember(),
          api.getAssociationBalanceSummary(),
          // pageSize 120 pour couvrir jusqu'à une année d'avances (12 mois)
          // + l'historique récent sans risque de tronquer
          api.listMyContributions({ page: 1, pageSize: 120 }),
          api.listProjectsForMembers({ page: 1, pageSize: 5 }),
          api.listContentsForMembers({ page: 1, pageSize: 5 }),
          api.listLateMembersVisible({ page: 1, pageSize: 5 }),
          // 🔥 AJOUT : compteurs pour le bandeau "Actions requises".
          api.getMemberPendingActions(),
        ]);

        if (dashRes.status === 'fulfilled') {
          const res = dashRes.value as DashboardData;

          if (res.virtualCard && res.virtualCard.user && res.me) {
            if (!res.virtualCard.user.function && res.me.function) {
              res.virtualCard.user.function = res.me.function;
            }
            if (!res.virtualCard.user.professionalStatus && res.me.professionalStatus) {
              res.virtualCard.user.professionalStatus = res.me.professionalStatus;
            }
            if (!res.virtualCard.user.originVillage && res.me.originSubPrefecture) {
              res.virtualCard.user.originVillage = res.me.originSubPrefecture;
            }
          }

          if (res.virtualCard?.user) {
            const u = res.virtualCard.user as { profilePhotoUrl?: string | null };
            if (u.profilePhotoUrl === null) u.profilePhotoUrl = undefined;
          }

          if (projectsRes.status === 'fulfilled') {
            const rawItems = projectsRes.value.items as unknown as RawApiProject[];
            res.projectsInProgress = rawItems
              .filter(p => !['DRAFT', 'CANCELLED', 'ARCHIVED'].includes(p.status as string))
              .map(p => ({
                id: p.id,
                title: p.title,
                summary: p.summary,
                description: p.description,
                startsAt: p.startsAt,
                endsAt: p.endsAt,
                createdAt: p.createdAt,
                updatedAt: p.updatedAt,
                status: p.status,
                coverImageFileId: p.coverImageFileId,
                ...pickProjectMedia(p),
                locationText: p.locationText,
                budgetPlanned: p.budgetPlanned,
                budgetAmount: p.budgetAmount,
                budgetSpent: p.budgetSpent,
                amountSpent: p.amountSpent,
                attachments: Array.isArray(p.attachments)
                  ? p.attachments.map(a => ({ file: a as unknown as CarouselPhoto }))
                  : null,
              })) as ExtendedCarouselProject[];
            if (res.stats) res.stats.activeProjects = res.projectsInProgress.length;
          }
          if (contentsRes.status === 'fulfilled') {
            res.latestContents = (contentsRes.value.items as ContentPost[]).slice(0, 5);
          }
          if (lateRes.status === 'fulfilled') {
            res.lateMembersPreview = lateRes.value.items as Array<{ id: string; firstName: string; lastName: string; lateMonths?: number }>;
          }

          setData(res);
        } else {
          setError(dashRes.reason instanceof Error ? dashRes.reason.message : 'Erreur chargement dashboard');
        }

        if (balanceRes.status === 'fulfilled') {
          setBalanceSummary(balanceRes.value as BalanceSummary);
        }
        if (contribRes.status === 'fulfilled') {
          setMyContributions((contribRes.value?.items ?? []) as ExtendedContribution[]);
        }
        // 🔥 AJOUT
        if (pendingActionsRes.status === 'fulfilled') {
          setPendingActions(pendingActionsRes.value);
        }

        // ── Popup uniquement après une cotisation soumise ← CHANGÉ ──────────
        // Logique : une seule fois par contribution (clé = userId + contributionId).
        // Le popup NE s'affiche PAS si la personne est en retard sans avoir rien soumis.
        // Il s'affiche une unique fois lorsqu'une contribution passe en PENDING_VALIDATION.
        const popupUserId = (dashRes.status === 'fulfilled'
          ? (dashRes.value as DashboardData)?.me?.id
          : null) ?? 'anon';

        const allContribs: ExtendedContribution[] = [
          ...(contribRes.status === 'fulfilled'
            ? ((contribRes.value?.items ?? []) as ExtendedContribution[])
            : []),
          ...(dashRes.status === 'fulfilled'
            ? ((dashRes.value?.recentContributions ?? []) as ExtendedContribution[])
            : []),
        ];
        const seen = new Set<string>();
        const latestPending = allContribs
          .filter(c => { if (seen.has(c.id)) return false; seen.add(c.id); return true; })
          .filter(c => c.status === 'PENDING_VALIDATION')
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];

        if (latestPending) {
          setTimeout(() => {
            const popupKey = `wp_seen_${popupUserId}_${latestPending.id}`;
            if (!sessionStorage.getItem(popupKey)) {
              sessionStorage.setItem(popupKey, '1');
              setShowWelcomePopup(true);
            }
          }, 500);
        }

      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur inattendue');
      }
    };
    void fetchAll();
  }, []);

  const recentContribs = useMemo<ExtendedContribution[]>(() => {
    return myContributions.length > 0
      ? myContributions
      : (data?.recentContributions ?? []) as ExtendedContribution[];
  }, [myContributions, data?.recentContributions]);

  const myAntennaId = data?.me?.antennaId;
  const myAntenna = data?.antennaBalances?.find(a => a.id === myAntennaId);
  const cur = data?.stats?.currency || myAntenna?.currency || balanceSummary?.currency || 'EUR';

  // lateMonths vient du backend (source de vérité — calculé via monthReference/yearReference)
  const lateMonths = data?.stats?.lateMonths ?? 0;

  const lastContribDate = useMemo(() => {
    const fromStats = data?.stats?.myLastContributionAt;
    if (fromStats) return fromStats;
    if (recentContribs.length > 0) {
      const dates = recentContribs
        .map(c => new Date(c.depositedAt || c.createdAt).getTime())
        .filter(t => !isNaN(t));
      if (dates.length > 0) return new Date(Math.max(...dates)).toISOString();
    }
    return null;
  }, [data?.stats?.myLastContributionAt, recentContribs]);

  // ── hasPendingContribution ← CHANGÉ (DONATION inclus) ────────────────────
  // Détecte si une cotisation (régulière, retard) OU un don a été soumis
  // mais n'est pas encore validé par l'admin.
  const hasPendingContribution = useMemo(() => {
    return recentContribs.some(c =>
      (c.purpose === 'REGULAR_QUOTA' || c.purpose === 'LATE_QUOTA' || c.purpose === 'DONATION') &&
      c.status === 'PENDING_VALIDATION',
    );
  }, [recentContribs]);

  // ── hasPendingCard ─────────────────────────────────────────────────────────
  // Détecte si une carte membre a été soumise mais n'est pas encore validée.
  const hasPendingCard = useMemo(() => {
    return recentContribs.some(c =>
      c.purpose === 'MEMBERSHIP_CARD' &&
      c.status === 'PENDING_VALIDATION',
    );
  }, [recentContribs]);

  const popupCurrency = cur || 'EUR';
  const firstName = data?.me?.firstName || data?.virtualCard?.user?.firstName || 'Membre';

  type StatCard = {
    label: string; value: string | number; icon: React.ReactNode;
    color: string; bg: string; sub: string; spanClass: string;
    urgent?: boolean; clickable?: boolean; onClick?: () => void;
  };

  const mbCurrencyGroups = useMemo(() => {
    if (!data?.antennaBalances) return {} as Record<string, { total: number; antennas: { id: string; name: string; balance: number; currency: string }[] }>;
    return data.antennaBalances.reduce<Record<string, { total: number; antennas: { id: string; name: string; balance: number; currency: string }[] }>>((acc, curr) => {
      const c = curr.currency || 'EUR';
      if (!acc[c]) acc[c] = { total: 0, antennas: [] };
      acc[c].total += curr.balance;
      acc[c].antennas.push(curr);
      return acc;
    }, {});
  }, [data]);

  // ── AJOUTÉ : nombre d'antennes distinctes (déduplication par id — une
  //   même antenne peut apparaître plusieurs fois dans antennaBalances,
  //   une fois par devise qu'elle détient).
  const antennaCount = useMemo(() => {
    if (!data?.antennaBalances) return 0;
    return new Set(data.antennaBalances.map(a => a.id)).size;
  }, [data]);

  // 🔥 AJOUT : items du bandeau "Actions requises" — visibilité seule pour
  // la plupart (cotisation payée par un tiers, dépenses/documents/infos
  // récents, communications), vraie file d'attente pour les événements
  // (RSVP non encore donné).
  const pendingActionItems: PendingActionItem[] = useMemo(() => {
    if (!pendingActions) return [];
    return [
      {
        id: 'contributions-by-other',
        label: pendingActions.contributionsBySomeoneElse > 1 ? 'Cotisations payées pour vous' : 'Cotisation payée pour vous',
        count: pendingActions.contributionsBySomeoneElse,
        color: '#059669', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)',
        icon: (
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        ),
        onClick: () => router.push('/member/contributions/history'),
      },
      {
        id: 'events-to-respond',
        label: pendingActions.eventsToRespond > 1 ? 'Événements à confirmer' : 'Événement à confirmer',
        count: pendingActions.eventsToRespond,
        color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)',
        icon: (
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        ),
        onClick: () => router.push('/member/events'),
      },
      {
        id: 'communications',
        label: pendingActions.unreadCommunications > 1 ? 'Communications reçues' : 'Communication reçue',
        count: pendingActions.unreadCommunications,
        color: '#2563EB', bg: 'var(--bg-eff6ff, #EFF6FF)', border: 'var(--bd-bfdbfe, #BFDBFE)',
        icon: (
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
        ),
        onClick: () => router.push('/member/notifications'),
      },
      {
        id: 'expenses',
        label: 'Nouvelles dépenses publiées',
        count: pendingActions.recentExpenses,
        color: '#DC2626', bg: 'var(--bg-fef2f2, #FEF2F2)', border: 'var(--bd-fecaca, #FECACA)',
        icon: (
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
          </svg>
        ),
        onClick: () => router.push('/member/expenses'),
      },
      {
        id: 'documents',
        label: 'Nouveaux documents',
        count: pendingActions.recentDocuments,
        color: '#7C3AED', bg: 'var(--bg-f5f3ff, #F5F3FF)', border: 'var(--bd-ddd6fe, #DDD6FE)',
        icon: (
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
          </svg>
        ),
        onClick: () => router.push('/member/documents'),
      },
      {
        id: 'contents',
        label: 'Nouvelles informations',
        count: pendingActions.recentContents,
        color: '#0891B2', bg: 'var(--bg-ecfeff, #ECFEFF)', border: 'var(--bd-a5f3fc, #A5F3FC)',
        icon: (
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" />
          </svg>
        ),
        onClick: () => router.push('/member/contents'),
      },
    ];
  }, [pendingActions, router]);

  const stats: StatCard[] = data ? [
    // ── AJOUTÉ : Membres / Antennes / Projets en cours (visibilité déjà
    //   offerte côté admin et super-admin) ──
    {
      label: 'Membres',
      value: data.stats.members ?? '—',
      icon: <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>,
      color: '#2563EB', bg: 'var(--bg-eff6ff, #EFF6FF)', sub: 'Membres actifs', spanClass: 'mb-span-1',
    },
    {
      label: 'Antennes',
      value: antennaCount > 0 ? antennaCount : '—',
      icon: <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M8.288 15.038a5.25 5.25 0 017.424 0M5.106 11.856c3.807-3.808 9.98-3.808 13.788 0M1.924 8.674c5.565-5.565 14.587-5.565 20.152 0M12.53 18.22l-.53.53-.53-.53a.75.75 0 011.06 0z"/></svg>,
      color: '#7C3AED', bg: 'var(--bg-f5f3ff, #F5F3FF)', sub: 'Sections locales', spanClass: 'mb-span-1',
    },
    {
      label: 'Projets en cours',
      value: data.stats.activeProjects ?? 0,
      icon: <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 012-2h2a2 2 0 012 2"/></svg>,
      color: '#0891B2', bg: 'var(--bg-ecfeff, #ECFEFF)', sub: "Suivis par l'association", spanClass: 'mb-span-1',
    },
    ...FIXED_CURRENCIES_MEMBER.map(({ cur: fc, label, color, bg }) => {
      const grp = mbCurrencyGroups[fc] ?? { total: 0, antennas: [] };
      return {
        label,
        value: formatCurrency(grp.total, fc),
        icon: <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3"/></svg>,
        color, bg,
        sub: grp.antennas.length > 0 ? `${grp.antennas.length} antenne${grp.antennas.length > 1 ? 's' : ''} · Clic` : 'Aucune antenne · Clic',
        clickable: true,
        onClick: () => setSelectedCurrency(fc),
        spanClass: 'mb-span-1',
      };
    }),
    {
      label: 'Retard', value: `${lateMonths} mois`,
      icon: <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>,
      color: lateMonths > 0 ? '#DC2626' : '#059669', bg: lateMonths > 0 ? 'var(--bg-fef2f2, #FEF2F2)' : 'var(--bg-ecfdf5, #ECFDF5)',
      sub: lateMonths > 0 ? 'Mois non cotisés' : 'À jour !', urgent: lateMonths > 2, spanClass: 'mb-span-1',
    },
    {
      label: 'Dernière cotisation', value: lastContribDate ? formatDate(lastContribDate) : '—',
      icon: <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>,
      color: '#4B5563', bg: 'var(--bg-f3f4f6, #F3F4F6)', sub: 'Date du dernier versement', spanClass: 'mb-span-1',
    },
  ] : [];

  return (
    <AppShell title="Espace membre">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600&family=DM+Sans:wght@400;500;600;700;800&display=swap');

        @keyframes mbin  { to { opacity: 1; transform: translateY(0); } }
        @keyframes mbin2 { from { opacity: 0; } to { opacity: 1; } }
        @keyframes mbscale2 {
          from { opacity: 0; transform: scale(0.94); }
          to   { opacity: 1; transform: scale(1); }
        }
        @keyframes mbpulse { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:.3;transform:scale(.8)} }
        @keyframes mbspin  { to { transform: rotate(360deg); } }

        .mb-wrap {
          font-family: 'DM Sans', sans-serif;
          padding: clamp(1.25rem, 3vw, 2rem);
          padding-bottom: 8rem;
          max-width: 1280px; margin: 0 auto;
        }

        .mb-header {
          display: flex; align-items: flex-end; justify-content: space-between;
          flex-wrap: wrap; gap: 1rem;
          margin-bottom: 2rem; padding-bottom: 1.5rem;
          border-bottom: 1px solid rgba(37,99,235,0.10);
          opacity: 0; transform: translateY(10px);
          animation: mbin 0.5s 0.05s cubic-bezier(.22,1,.36,1) forwards;
        }
        .mb-eyebrow {
          font-size: 0.68rem; font-weight: 800; letter-spacing: 0.12em;
          text-transform: uppercase; color: var(--fg-2563eb, #2563EB); margin-bottom: 0.4rem;
          display: flex; align-items: center; gap: 0.4rem;
        }
        .mb-eyebrow-dot {
          width: 6px; height: 6px; background: #3B82F6; border-radius: 50%;
          animation: mbpulse 2s ease-in-out infinite;
        }
        .mb-title {
          font-family: 'Cormorant Garamond', serif;
          font-size: clamp(1.6rem, 3.5vw, 2.1rem);
          font-weight: 600; color: var(--fg-111827, #111827);
          letter-spacing: -0.02em; line-height: 1.15;
        }
        .mb-title span {
          background: linear-gradient(135deg, #1D4ED8, #3B82F6);
          -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text;
        }
        .mb-greeting-chip {
          font-size: 0.8rem; font-weight: 600; color: var(--fg-374151, #374151);
          background: rgba(37,99,235,0.06); border: 1px solid rgba(37,99,235,0.15);
          border-radius: 8px; padding: 0.5rem 1rem; white-space: nowrap;
        }

        .mb-stats {
          display: grid; grid-template-columns: repeat(6, 1fr);
          gap: 0.75rem; margin-bottom: 1.5rem;
        }
        .mb-span-1 { grid-column: span 1; }
        @media (max-width: 1100px) { .mb-stats { grid-template-columns: repeat(3, 1fr); } }

        .mb-stat {
          display: flex; flex-direction: column; align-items: center; text-align: center;
          background: rgb(var(--bgc-253-253-255, 253 253 255) / 0.9); backdrop-filter: blur(12px);
          border-radius: 18px; padding: 1.2rem 1.25rem;
          border: 1px solid rgba(37,99,235,0.12);
          box-shadow: 0 4px 12px rgba(37,99,235,0.04), 0 0 0 1px rgba(255,255,255,0.8) inset;
          position: relative; overflow: hidden;
          opacity: 0; transform: translateY(14px);
          animation: mbin 0.5s cubic-bezier(.22,1,.36,1) forwards;
          transition: transform 0.2s, box-shadow 0.2s;
        }
        .mb-stat-clickable { cursor: pointer; }
        .mb-stat-clickable:hover {
          transform: translateY(-3px) scale(1.01);
          box-shadow: 0 12px 24px rgba(37,99,235,0.12), 0 0 0 1px rgba(255,255,255,0.9) inset;
        }
        .mb-stat:not(.mb-stat-clickable):hover {
          transform: translateY(-2px);
          box-shadow: 0 8px 22px rgba(37,99,235,0.08), 0 0 0 1px rgba(255,255,255,0.9) inset;
        }
        .mb-stat-accent {
          position: absolute; top: 0; left: 0; right: 0; height: 4px;
          border-radius: 18px 18px 0 0;
        }
        .mb-stat-top {
          display: flex; flex-direction: column-reverse; align-items: center; justify-content: center;
          gap: 0.4rem; margin-bottom: 0.8rem; width: 100%;
        }
        .mb-stat-label {
          font-size: 0.68rem; font-weight: 800; letter-spacing: 0.08em;
          text-transform: uppercase; color: var(--fg-4b5563, #4B5563); max-width: 110px; line-height: 1.4; text-align: center;
        }
        .mb-stat-icon {
          width: 36px; height: 36px; border-radius: 10px;
          display: flex; align-items: center; justify-content: center; flex-shrink: 0;
        }
        .mb-stat-value {
          font-family: 'Cormorant Garamond', serif;
          font-size: 1.85rem; font-weight: 700; color: var(--fg-111827, #111827);
          letter-spacing: -0.03em; line-height: 1; margin-bottom: 0.4rem; word-break: break-word; text-align: center;
        }
        .mb-stat-sub { font-size: 0.72rem; color: var(--fg-6b7280, #6B7280); font-weight: 600; text-align: center; }

        .mb-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1.25rem; margin-bottom: 1.5rem; }
        @media (max-width: 860px) { .mb-grid2 { grid-template-columns: 1fr; } }

        .mb-panel {
          background: rgb(var(--bgc-253-253-255, 253 253 255) / 0.9); backdrop-filter: blur(12px);
          border-radius: 20px; border: 1px solid rgba(37,99,235,0.12);
          box-shadow: 0 4px 15px rgba(37,99,235,0.03), 0 0 0 1px rgba(255,255,255,0.8) inset;
          overflow: hidden; max-width: 100%;
          opacity: 0; animation: mbin 0.5s cubic-bezier(.22,1,.36,1) forwards;
        }
        .mb-panel-head {
          display: flex; align-items: center; justify-content: space-between;
          padding: 1.2rem 1.4rem; border-bottom: 1px solid rgba(37,99,235,0.08);
        }
        .mb-panel-title {
          font-size: 0.78rem; font-weight: 800; letter-spacing: 0.08em;
          text-transform: uppercase; color: var(--fg-1f2937, #1F2937);
          display: flex; align-items: center; gap: 0.5rem;
        }
        .mb-panel-ico {
          width: 28px; height: 28px; background: var(--bg-eff6ff, #EFF6FF);
          border-radius: 8px; display: flex; align-items: center; justify-content: center;
          color: var(--fg-2563eb, #2563EB);
        }
        .mb-count-chip {
          font-size: 0.7rem; font-weight: 800; padding: 0.2rem 0.6rem;
          border-radius: 99px; background: var(--bg-eff6ff, #EFF6FF); color: var(--fg-1d4ed8, #1D4ED8); border: 1px solid var(--bd-bfdbfe, #BFDBFE);
        }
        .mb-panel-body { overflow-x: auto; width: 100%; -webkit-overflow-scrolling: touch; }
        .mb-table { width: 100%; border-collapse: collapse; }
        .mb-table thead tr { border-bottom: 1px solid rgba(37,99,235,0.1); }
        .mb-table thead th {
          padding: 0.75rem 1.4rem;
          font-size: 0.68rem; font-weight: 800; letter-spacing: 0.09em;
          text-transform: uppercase; color: var(--fg-6b7280, #6B7280); text-align: left;
        }
        .mb-table tbody tr {
          border-bottom: 1px solid rgba(37,99,235,0.06);
          transition: background 0.15s;
        }
        .mb-table tbody tr:last-child { border-bottom: none; }
        .mb-table tbody tr:hover { background: rgba(37,99,235,0.03); }
        .mb-table td {
          padding: 0.85rem 1.4rem;
          font-size: 0.82rem; color: var(--fg-1f2937, #1F2937); font-weight: 500;
          vertical-align: middle;
        }
        .mb-table td.mono {
          font-family: 'Cormorant Garamond', serif;
          font-size: 1.05rem; font-weight: 700; color: var(--fg-111827, #111827);
        }
        .mb-table td.muted { color: var(--fg-6b7280, #6B7280); font-size: 0.78rem; font-weight: 500; }

        .mb-contrib-row { cursor: pointer; -webkit-tap-highlight-color: transparent; }
        .mb-contrib-row:hover { background: rgba(37,99,235,0.04) !important; }
        .mb-contrib-row:active { background: rgba(37,99,235,0.08) !important; }

        .mb-cards-viewport { overflow: hidden; width: 100%; padding: 1.25rem 0; position: relative; }
        .mb-cards-track {
          display: flex; gap: 1rem; width: max-content;
          padding: 0 1.4rem;
          animation: panCards 18s ease-in-out infinite alternate;
        }
        .mb-cards-track:hover, .mb-cards-track:active { animation-play-state: paused; }
        @keyframes panCards {
          0%, 5% { transform: translateX(0); }
          95%, 100% { transform: translateX(calc(-100% + 100vw - 3rem)); }
        }
        @media (min-width: 1024px) {
          .mb-cards-track { animation: none; flex-wrap: wrap; width: 100%; }
        }

        .mb-true-card {
          min-width: 250px; max-width: 280px; flex: 0 0 auto;
          min-height: 180px;
          border-radius: 18px; padding: 1.1rem 1.25rem;
          display: flex; flex-direction: column; gap: 0.65rem;
          border: 1px solid rgba(255,255,255,0.6);
          box-shadow: 0 4px 15px rgba(0,0,0,0.05); position: relative;
          cursor: pointer; transition: transform 0.2s, box-shadow 0.2s;
        }
        .mb-true-card:hover { transform: translateY(-4px); box-shadow: 0 8px 25px rgba(0,0,0,0.08); }
        .mb-tc-proj { background: linear-gradient(135deg, var(--bg-eff6ff, #EFF6FF) 0%, var(--bg-dbeafe, #DBEAFE) 100%); border-color: var(--bd-bfdbfe, #BFDBFE); }
        .mb-tc-news { background: linear-gradient(135deg, var(--bg-ecfdf5, #ECFDF5) 0%, var(--bg-d1fae5, #D1FAE5) 100%); border-color: var(--bd-a7f3d0, #A7F3D0); }
        .mb-tc-title { font-size: 0.95rem; font-weight: 800; color: var(--fg-111827, #111827); line-height: 1.3; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
        .mb-tc-meta { font-size: 0.72rem; color: var(--fg-4b5563, #4B5563); font-weight: 500; display: flex; align-items: center; gap: 0.4rem; margin-top: auto; }
        .mb-tc-btn { font-size: 0.65rem; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; margin-top: 0.4rem; }
        .mb-empty { text-align: center; padding: 2.5rem 1rem; color: var(--fg-9ca3af, #9CA3AF); font-size: 0.85rem; font-weight: 500; }

        .mb-member-pill { display: flex; align-items: center; gap: 0.6rem; }
        .mb-avatar-sm {
          width: 30px; height: 30px; border-radius: 50%;
          background: linear-gradient(135deg, #2563EB, #3B82F6);
          display: flex; align-items: center; justify-content: center;
          font-size: 0.65rem; font-weight: 700; color: white; flex-shrink: 0;
        }
        .mb-late-bar { display: flex; align-items: center; gap: 0.6rem; }
        .mb-late-track { flex: 1; height: 5px; background: var(--bg-fee2e2, #FEE2E2); border-radius: 99px; overflow: hidden; max-width: 65px; }
        .mb-late-fill  { height: 100%; background: #DC2626; border-radius: 99px; }

        .mb-fab {
          position: fixed; bottom: calc(64px + 1rem); right: 1rem; z-index: 100;
          background: linear-gradient(135deg, #10B981 0%, #065F46 100%);
          color: white; border: none; border-radius: 50px;
          padding: 0.85rem 1.4rem;
          font-family: 'DM Sans', sans-serif; font-weight: 700; font-size: 0.88rem;
          cursor: pointer; display: flex; align-items: center; gap: 0.55rem;
          box-shadow: 0 6px 20px rgba(16,185,129,0.35), 0 2px 8px rgba(0,0,0,0.12);
          transition: transform 0.2s, box-shadow 0.2s;
          opacity: 0; animation: mbin 0.5s 0.5s cubic-bezier(.22,1,.36,1) forwards;
        }
        .mb-fab:hover { transform: translateY(-3px) scale(1.03); box-shadow: 0 10px 28px rgba(16,185,129,0.45), 0 4px 10px rgba(0,0,0,0.15); }
        .mb-fab:active { transform: scale(0.97); }

        .mb-modal-overlay {
          position: fixed; inset: 0; z-index: 200;
          background: rgba(0,0,0,0.55); backdrop-filter: blur(6px);
          display: flex; align-items: center; justify-content: center;
          padding: 1.5rem; animation: mbin2 0.25s ease forwards;
        }
        .mb-modal-inner {
          position: relative; width: 100%; max-width: 420px;
          animation: mbscale2 0.3s cubic-bezier(.22,1,.36,1) forwards;
        }
        .mb-modal-close {
          position: absolute; top: -0.75rem; right: -0.75rem; z-index: 10;
          width: 34px; height: 34px; background: var(--bg-ffffff, white);
          border: 1px solid rgba(0,0,0,0.12); border-radius: 50%; cursor: pointer;
          display: flex; align-items: center; justify-content: center;
          box-shadow: 0 2px 8px rgba(0,0,0,0.15); color: var(--fg-374151, #374151);
          transition: background 0.15s, transform 0.15s;
        }
        .mb-modal-close:hover { background: var(--bg-f3f4f6, #F3F4F6); transform: scale(1.1); }

        .mb-error {
          display: flex; align-items: center; gap: 0.6rem;
          padding: 1rem 1.25rem;
          background: rgba(185,28,28,0.06); border: 1px solid rgba(185,28,28,0.18);
          border-radius: 14px; color: var(--fg-b91c1c, #B91C1C); font-size: 0.82rem;
          margin-bottom: 1.5rem; font-family: 'DM Sans', sans-serif;
        }
        .mb-loader {
          display: flex; flex-direction: column;
          align-items: center; justify-content: center;
          min-height: 55vh; gap: 1rem;
          color: var(--fg-6b7280, #6B7280); font-size: 0.85rem; font-weight: 600;
          font-family: 'DM Sans', sans-serif;
        }
        .mb-ring {
          width: 40px; height: 40px;
          border: 3px solid rgba(37,99,235,0.1); border-top-color: #2563EB;
          border-radius: 50%; animation: mbspin 0.8s linear infinite;
        }

        .mb-status-badge { display: inline-flex; align-items: center; gap: 0.28rem; font-size: 0.7rem; font-weight: 800; border-radius: 99px; padding: 0.18rem 0.6rem; white-space: nowrap; }
        .mb-status-dot { width: 5px; height: 5px; border-radius: 50%; flex-shrink: 0; }
        .mb-motif-badge { display: inline-flex; align-items: center; gap: 0.28rem; font-size: 0.68rem; font-weight: 600; border-radius: 99px; padding: 0.18rem 0.55rem; white-space: nowrap; max-width: 100%; min-width: 0; vertical-align: middle; }
        .mb-motif-icon { flex-shrink: 0; }
        .mb-motif-text { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
        .truncate-cell { max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

        @media (max-width: 768px) {
          .hide-mobile { display: none !important; }
          .mb-stats { grid-template-columns: repeat(3, 1fr); gap: 0.4rem; }
          .mb-stat { padding: 0.6rem 0.5rem !important; border-radius: 12px !important; }
          .mb-stat-value  { font-size: 1.15rem !important; margin-bottom: 0.2rem !important; }
          .mb-stat-label  { font-size: 0.5rem !important; letter-spacing: 0 !important; line-height: 1.2 !important; }
          .mb-stat-sub    { font-size: 0.55rem !important; }
          .mb-stat-icon   { width: 26px !important; height: 26px !important; border-radius: 7px !important; }
          .mb-stat-icon svg { width: 13px; height: 13px; }
          .mb-stat-top    { gap: 0.25rem !important; margin-bottom: 0.4rem !important; }
          .mb-panel-head  { padding: 1rem; }
          .mb-table th, .mb-table td { padding: 0.6rem 0.8rem; font-size: 0.72rem; }
          /* Cotisations récentes : 3 colonnes visibles (Date masquée) qui tiennent TOUJOURS dans le panneau */
          .mb-table-contrib { table-layout: fixed; }
          .mb-table-contrib th, .mb-table-contrib td { padding: 0.6rem 0.4rem; overflow: hidden; }
          .mb-table-contrib th:first-child, .mb-table-contrib td:first-child { padding-left: 0.8rem; }
          .mb-table-contrib th:last-child, .mb-table-contrib td:last-child { padding-right: 0.8rem; }
          .mb-table-contrib th { font-size: 0.6rem; letter-spacing: 0.05em; }
          .mb-table-contrib th:nth-child(1) { width: 42%; }
          .mb-table-contrib th:nth-child(3) { width: 27%; }
          .mb-table-contrib th:nth-child(4) { width: 31%; }
          .mb-table-contrib td.mono { font-size: 0.95rem; white-space: nowrap; }
          .mb-table-contrib .mb-motif-badge { display: flex; width: fit-content; max-width: 100%; box-sizing: border-box; }
          .mb-table-contrib .mb-status-badge { font-size: 0.64rem; padding: 0.16rem 0.45rem; max-width: 100%; }
          .mb-table-contrib .mb-status-dot { width: 4px; height: 4px; }
          .mb-fab span { display: none; }
          .mb-fab { padding: 0.85rem; border-radius: 50%; }
        }
      `}</style>

      {error && (
        <div className="mb-wrap">
          <div className="mb-error">
            <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
              <circle cx="12" cy="12" r="10" /><path strokeLinecap="round" d="M12 8v4m0 4h.01" />
            </svg>
            {error}
          </div>
        </div>
      )}

      {!data && !error && (
        <div className="mb-loader">
          <div className="mb-ring" />
          <span>Chargement de votre espace…</span>
        </div>
      )}

      {data && (
        <div className="mb-wrap">
          <ElectionHomeBanner />
          <LateReminderBanner />
          <ProfileCompletionBanner />
          <PushOptInCard />
          <div className="mb-header">
            <div>
              <div className="mb-eyebrow"><div className="mb-eyebrow-dot" />Espace membre</div>
              <h1 className="mb-title">Bonjour, <span>{firstName}</span></h1>
            </div>
            <div className="mb-greeting-chip">
              {new Date().toLocaleDateString(appLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
          </div>

          {/* 🔥 AJOUT : bandeau "Actions requises" côté membre — cotisation
              payée par un tiers, événement à confirmer, communication reçue,
              dépenses/documents/informations récents. */}
          <PendingActionsAlertBar items={pendingActionItems} />

          {/* 🔥 CORRIGÉ : MemberStatusBanner n'accepte qu'une seule prop
              `me: UserSummary` (il dérive lui-même le reste en interne) —
              plus de lateMonths/hasPendingContribution/hasPendingCard ici. */}
          <MemberStatusBanner me={data.me} />

          <div className="mb-stats">
            {stats.map((s, i) => (
              <div
                key={s.label}
                className={`mb-stat${s.clickable ? ' mb-stat-clickable' : ''}`}
                style={{ animationDelay: `${0.1 + i * 0.05}s` }}
                onClick={s.onClick}
                role={s.clickable ? 'button' : undefined}
                tabIndex={s.clickable ? 0 : undefined}
              >
                <div className="mb-stat-accent" style={{ background: `linear-gradient(90deg,${s.color},${s.color}55)` }} />
                <div className="mb-stat-top">
                  <div className="mb-stat-icon" style={{ background: s.bg, color: s.color }}>{s.icon}</div>
                  <span className="mb-stat-label">{s.label}</span>
                </div>
                <div className="mb-stat-value" style={{ color: s.urgent ? s.color : 'var(--fg-111827, #111827)' }}>{s.value}</div>
                <div className="mb-stat-sub">{s.sub}</div>
              </div>
            ))}
          </div>

          {/* 🔒 CONSERVÉ TEL QUEL : plus d'affichage automatique de la carte
              ici. Elle reste accessible uniquement via le bouton flottant
              "Ma carte" plus bas (modale), exactement comme dans l'ancien
              fichier. */}
          <div style={{ marginTop: '1.5rem', marginBottom: '1.5rem' }}>
            <DashboardCarousel
              projects={data.projectsInProgress}
              news={data.latestContents}
              accent="member"
              onOpenProject={id => setSelectedProject(data.projectsInProgress.find(p => p.id === id) ?? null)}
            />
          </div>

          <div className="mb-grid2">
            <div className="mb-panel" style={{ animationDelay: '0.3s' }}>
              <div className="mb-panel-head">
                <div className="mb-panel-title">
                  <div className="mb-panel-ico">
                    <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                  </div>
                  Mes cotisations récentes
                </div>
                {recentContribs.length > 0 && <span className="mb-count-chip">{recentContribs.length}</span>}
              </div>
              <div className="mb-panel-body">
                <table className="mb-table mb-table-contrib">
                  <thead>
                    <tr>
                      <th>Motif</th>
                      <th className="hide-mobile">Date</th>
                      <th>Montant</th>
                      <th>Statut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentContribs.length === 0 ? (
                      <EmptyRow cols={4} label="Aucune cotisation pour le moment" />
                    ) : (
                      recentContribs.slice(0, 6).map((c) => {
                        const pc = getPurposeConfig(c.purpose);
                        return (
                          <tr key={c.id} className="mb-contrib-row" onClick={() => setSelectedContribution(c)}>
                            <td>
                              {pc ? (
                                <span className="mb-motif-badge" style={{ background: pc.bg, color: pc.color }}>
                                  <span className="mb-motif-icon">{pc.icon}</span>
                                  <span className="mb-motif-text">{pc.label}</span>
                                </span>
                              ) : (
                                <span className="mb-motif-badge" style={{ background: 'var(--bg-f3f4f6, #F3F4F6)', color: 'var(--fg-4b5563, #4B5563)' }}>—</span>
                              )}
                            </td>
                            <td className="hide-mobile muted">{formatDate(c.depositedAt || c.createdAt)}</td>
                            <td className="mono">{formatCurrency(c.amount, c.currency || cur)}</td>
                            <td><StatusBadge status={c.status} /></td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mb-panel" style={{ animationDelay: '0.35s' }}>
              <div className="mb-panel-head">
                <div className="mb-panel-title">
                  <div className="mb-panel-ico" style={{ background: 'var(--bg-fef2f2, #FEF2F2)', color: 'var(--fg-dc2626, #DC2626)' }}>
                    <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
                  </div>
                  Retardataires
                </div>
                <button
                  onClick={() => router.push('/member/late-members')}
                  style={{ background: 'none', border: 'none', color: 'var(--fg-2563eb, #2563EB)', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                >
                  Voir tout
                  <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3"/></svg>
                </button>
              </div>
              <div className="mb-panel-body">
                <table className="mb-table">
                  <thead>
                    <tr>
                      <th>Membre</th>
                      <th>Retard</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.lateMembersPreview ?? []).length === 0 ? (
                      <EmptyRow cols={2} label="Aucun retardataire 🎉" />
                    ) : (
                      data.lateMembersPreview.map((m) => (
                        <tr key={m.id}>
                          <td>
                            <div className="mb-member-pill">
                              <div className="mb-avatar-sm">{`${m.firstName[0] ?? ''}${m.lastName[0] ?? ''}`.toUpperCase()}</div>
                              <span className="truncate-cell">{m.firstName} {m.lastName}</span>
                            </div>
                          </td>
                          <td>
                            <div className="mb-late-bar">
                              <div className="mb-late-track">
                                <div className="mb-late-fill" style={{ width: `${Math.min(100, ((m.lateMonths ?? 0) / 6) * 100)}%` }} />
                              </div>
                              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--fg-dc2626, #DC2626)', whiteSpace: 'nowrap' }}>{m.lateMonths ?? 0} mois</span>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="mb-panel" style={{ animationDelay: '0.4s', marginBottom: '1.5rem' }}>
            <div className="mb-panel-head">
              <div className="mb-panel-title">
                <div className="mb-panel-ico" style={{ background: 'var(--bg-ecfdf5, #ECFDF5)', color: 'var(--fg-059669, #059669)' }}>
                  <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z"/></svg>
                </div>
                Informations récentes
              </div>
            </div>
            <div className="mb-cards-viewport">
              {(data.latestContents ?? []).length === 0 ? (
                <div className="mb-empty">Aucune actualité publiée</div>
              ) : (
                <div className="mb-cards-track">
                  {data.latestContents.map(c => (
                    <div key={c.id} className="mb-true-card mb-tc-news" onClick={() => setSelectedContent(c)}>
                      <StatusBadge status={c.status} />
                      <div className="mb-tc-title">{c.title}</div>
                      <div className="mb-tc-meta">
                        <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                        Publié le {formatDate(c.createdAt)}
                      </div>
                      <div className="mb-tc-btn" style={{ color: 'var(--fg-059669, #059669)' }}>Lire l&apos;article ➔</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="mb-panel" style={{ animationDelay: '0.45s' }}>
            <div className="mb-panel-head">
              <div className="mb-panel-title">
                <div className="mb-panel-ico" style={{ background: 'var(--bg-eff6ff, #EFF6FF)', color: 'var(--fg-2563eb, #2563EB)' }}>
                  <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 012-2h2a2 2 0 012 2"/></svg>
                </div>
                Projets en cours
              </div>
            </div>
            <div className="mb-cards-viewport">
              {(data.projectsInProgress ?? []).length === 0 ? (
                <div className="mb-empty">Aucun projet actif pour le moment</div>
              ) : (
                <div className="mb-cards-track">
                  {data.projectsInProgress.map(p => (
                    <div key={p.id} className="mb-true-card mb-tc-proj" onClick={() => setSelectedProject(p)}>
                      <StatusBadge status={p.status || 'DRAFT'} />
                      <div className="mb-tc-title">{p.title}</div>
                      <div className="mb-tc-meta">
                        <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                        Mis à jour le {formatDate(p.updatedAt || p.createdAt || null)}
                      </div>
                      <div className="mb-tc-btn" style={{ color: 'var(--fg-2563eb, #2563EB)' }}>Voir le projet ➔</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 🔒 CONSERVÉ TEL QUEL : même bouton flottant, même position, même
          comportement que l'ancien fichier — révèle la carte via une modale,
          au lieu de rediriger vers le formulaire de cotisation. */}
      {data && (
        <button type="button" className="mb-fab" onClick={() => setIsCardVisible(true)} aria-label="Afficher ma carte virtuelle">
          <svg width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z"/>
          </svg>
          Ma carte
        </button>
      )}

      {/* 🔒 CONSERVÉ TEL QUEL : modale de la carte, identique à l'ancien fichier. */}
      {isCardVisible && (
        <div className="mb-modal-overlay" onClick={() => setIsCardVisible(false)}>
          <div className="mb-modal-inner" onClick={e => e.stopPropagation()}>
            <button type="button" className="mb-modal-close" onClick={() => setIsCardVisible(false)} aria-label="Fermer">
              <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/>
              </svg>
            </button>
            <VirtualCardWidget card={data?.virtualCard || null}/>
          </div>
        </div>
      )}

      {showBalanceModal && <BalanceModal summary={balanceSummary} onClose={() => setShowBalanceModal(false)} />}
      {selectedCurrency && (
        <CurrencyBalancesModal
          currency={selectedCurrency}
          balances={mbCurrencyGroups[selectedCurrency]?.antennas}
          onClose={() => setSelectedCurrency(null)}
        />
      )}
      {selectedProject && <ProjectDetailModal project={selectedProject} onClose={() => setSelectedProject(null)} />}
      {selectedContent && <ContentDetailModal content={selectedContent} onClose={() => setSelectedContent(null)} />}
      {selectedContribution && (
        <ContributionDetailModal item={selectedContribution} currency={cur} onClose={() => setSelectedContribution(null)} />
      )}
      {showWelcomePopup && (
        <WelcomePopup
          firstName={firstName}
          currency={popupCurrency}
          hasPendingContribution={hasPendingContribution}
          hasPendingCard={hasPendingCard}
          onClose={() => setShowWelcomePopup(false)}
        />
      )}
    </AppShell>
  );
}