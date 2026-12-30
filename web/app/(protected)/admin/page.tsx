// web/app/(protected)/admin/page.tsx
//
// v3.8 — 🆕 AJOUT : annonce des résultats des élections (<ElectionHomeBanner />) au-dessus des actions requises.
//
// v3.7 — 🔥 REFONTE DES PHOTOS DE PROJETS : nouvelle vitrine (grande photo, plein écran, journal d'avancement,
//   « Avant / Après »), bouton « Voir le projet » relié à la fiche. Toutes les informations des photos sont désormais
//   transmises (légende, type). 🔧 CORRIGÉ : les statuts « Suspendu », « À valider » et « Vote des membres »
//   s'affichaient « Brouillon » (fiche) ou en code anglais (cartes).
//
// 🌙 MODE SOMBRE (correctif) : fonds clairs oubliés (dégradés, rgba quasi blancs, palettes locales) convertis en variables --bg-*/--bgc-* (palette dans app/theme-dark.css). Mode clair strictement identique.
//
// 🌍 LANGUES : dates et montants formatés dans la langue active (appLocale()) au lieu de 'fr-FR' en dur.
//
// v3.6 — 🌙 THÈME SOMBRE : couleurs en dur remplacées par var(--rôle-couleur, couleur d'origine)
//   (palette dans app/theme-dark.css). Mode clair strictement identique ; mise en page inchangée.
//
// v3.5 — CHANGELOG :
// ── AJOUTÉ : carte "Virements à valider" dans le bandeau "Actions requises"
//    — même logique que approvals/contributions/proposals. Utilise
//    api.getTransfersReceived({ status: 'PENDING_VALIDATION' }) (déjà
//    existant côté api-client, scopé à l'antenne de l'admin côté backend
//    comme le reste des routes /admin), ajouté à la même volée
//    Promise.allSettled — aucun appel réseau séparé.
//
// v3.4 — AJOUTÉ : bandeau "Actions requises" (PendingActionsAlertBar, fichier
//    isolé) juste sous la date, avant la grille de stats — regroupe
//    adhésions à valider, cotisations à valider et propositions de projet
//    à examiner en cartes "respirantes" cliquables.
//
// v3.3 — CHANGELOG :
// ── CORRIGÉ (12/08) : "Taux de cotisation" utilisait
//    (membres - pendingApprovals)/membres — un calcul de "comptes non en
//    attente d'approbation", sans aucun rapport avec le paiement réel des
//    cotisations, malgré le libellé et le sous-texte "Membres à jour".
//    Remplacé par (membres - lateMembers.length)/membres, qui reflète
//    réellement la proportion de membres à jour (lateMembers déjà chargé
//    en state pour la carte "Retard" juste à côté — aucun appel réseau
//    supplémentaire).
// ── CORRIGÉ (12/08) : badge "Statut" tronqué dans "Cotisations récentes"
//    (et potentiellement "Demandes d'adhésion") sur écran étroit —
//    `.ad-panel` a overflow:hidden (coins arrondis), sans conteneur
//    scrollable à l'intérieur, donc une table plus large que le panneau
//    se faisait couper net. Ajout de overflow-x:auto sur .ad-panel-body.
//
// v3.2 — AJOUTÉ : section "Cotisations récentes" (manquante jusqu'ici — le
//    backend renvoyait déjà `recentPendingContributions` via
//    dashboard-antenna-admin.service.ts, mais le frontend l'ignorait
//    totalement). Nouveau panneau plein-largeur (ad-panel-full), tableau
//    Membre/Motif/Montant/Statut, même pattern que la table "Demandes
//    d'adhésion" déjà présente. Ajout de `currency` dans DashboardData.stats
//    (déjà renvoyé par le backend, absent du typage frontend) pour le repli
//    de devise, et d'un petit helper getPurposeConfig local (même mapping
//    que côté membre).
//
// v3.1 — CORRIGÉ (07/08) : texte figé "plus de 3 mois" dans l'alerte
//    "Membres en retard de cotisation" — le seuil réel de cette liste
//    (/admin/late-members, admin.service.ts::listLateMembers) est
//    désormais de 1 mois, pas 3.
//
// v3.0 — AJOUTÉ : panneaux "Projets en cours" et "Informations récentes" en
//    défilement horizontal (cartes ad-true-card), carrousel photo
//    (DashboardCarousel).

'use client';

import { appLocale } from '../../../lib/languages';
import { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '../../../components/layout/AppShell';
import { DashboardCarousel, CarouselProject, CarouselPhoto } from '../../../components/member/DashboardCarousel';
import { dashboardStatusStyle, pickProjectMedia } from '../../../lib/project-showcase';
import { ElectionHomeBanner } from '../../../components/candidacies/ElectionHomeBanner';
import { PendingActionsAlertBar, PendingActionItem } from '../../../components/admin/PendingActionsAlertBar';
import { api } from '../../../lib/api-client';
import { formatCurrency, formatDate } from '../../../lib/format';
import type { Project } from '../../../types/project';
import type { ContentPost } from '../../../types/content';

interface PendingAccount {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  createdAt: string;
}

// ── AJOUTÉ : forme minimale utile depuis listProjectProposals pour compter
//   les propositions encore en attente de décision (SUBMITTED/UNDER_REVIEW),
//   même logique que admin/project-proposals/page.tsx::isPending.
interface ProposalPendingEntry {
  status: string;
}

// ── AJOUTÉ : forme de recentPendingContributions telle que renvoyée par
//   dashboard-antenna-admin.service.ts (Contribution + member{firstName,lastName}).
interface RecentContributionEntry {
  id: string;
  amount: number;
  currency?: string;
  purpose?: string | null;
  status: string;
  createdAt: string;
  member?: { firstName: string; lastName: string } | null;
}

interface DashboardData {
  antennaName: string;
  stats: {
    members: number;
    pendingApprovals: number;
    pendingContributions: number;
    activeProjects: number;
    totalValidatedAmount?: number;
    // 🔥 AJOUT : déjà renvoyé par le backend (antenna.defaultCurrency), absent du typage.
    currency?: string;
  };
  antennaBalances?: {
    id: string;
    name: string;
    balance: number;
    currency: string;
  }[];
  recentPendingAccounts: PendingAccount[];
  // 🔥 AJOUT : déjà renvoyé par le backend, jamais consommé côté frontend jusqu'ici.
  recentPendingContributions?: RecentContributionEntry[];
}

type StatCard = {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  color: string;
  bg: string;
  sub: string;
  spanClass: string;
  trendUp?: boolean | null;
  urgent?: boolean;
  clickable?: boolean;
  onClick?: () => void;
};

// ── AJOUTÉ : retardataires (carte cliquable) ────────────────────────────────
// Le montant est estimé (mois de retard × cotisation mensuelle de la devise
// du membre, avec repli sur GNF si l'entrée ne précise pas de devise) tant
// que le backend ne renvoie pas un montant déjà calculé — cf. résumé final.
interface ApiFileAttachment {
  file?: { url?: string | null } | null;
}

interface LateMemberEntry {
  id: string;
  firstName: string;
  lastName: string;
  lateMonths?: number;
  antennaName?: string;
  currency?: string;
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

type PricingMap = Record<string, { monthlyQuota: number; membershipCard: number }>;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getInitials(first: string, last: string) {
  return `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase();
}

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const days = Math.floor(diff / 86400000);
  if (days === 0) return "Aujourd'hui";
  if (days === 1) return "Hier";
  if (days < 7) return `Il y a ${days} jours`;
  return new Date(dateStr).toLocaleDateString(appLocale(), { day: "numeric", month: "short" });
}

// 🔥 AJOUT : même mapping motif que côté membre (getPurposeConfig), pour la
// nouvelle table "Cotisations récentes".
function getPurposeConfig(purpose?: string | null) {
  const map: Record<string, { label: string; icon: string; color: string; bg: string }> = {
    REGULAR_QUOTA:   { label: 'Cotisation',   icon: '📅', color: '#059669', bg: 'var(--bg-ecfdf5, #ECFDF5)' },
    LATE_QUOTA:      { label: 'Retard',       icon: '⏰', color: '#DC2626', bg: 'var(--bg-fef2f2, #FEF2F2)' },
    MEMBERSHIP_CARD: { label: 'Carte membre', icon: '💳', color: '#2563EB', bg: 'var(--bg-eff6ff, #EFF6FF)' },
    DONATION:        { label: 'Don libre',    icon: '🤝', color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)' },
  };
  return purpose ? (map[purpose] ?? null) : null;
}

// 4 devises fixes — toujours affichées même si solde = 0
const FIXED_CURRENCIES = [
  { cur: "GNF", label: "Solde antennes (GNF)",    color: "#D97706", bg: "var(--bg-fffbeb, #FFFBEB)", border: "var(--bd-fde68a, #FDE68A)" },
  { cur: "EUR", label: "Solde antennes (Euro)",    color: "#2563EB", bg: "var(--bg-eff6ff, #EFF6FF)", border: "var(--bd-bfdbfe, #BFDBFE)" },
  { cur: "USD", label: "Solde antennes (Dollar)",  color: "#059669", bg: "var(--bg-ecfdf5, #ECFDF5)", border: "var(--bd-a7f3d0, #A7F3D0)" },
  { cur: "XOF", label: "Solde antennes (XOF)",     color: "#7C3AED", bg: "var(--bg-f5f3ff, #F5F3FF)", border: "var(--bd-ddd6fe, #DDD6FE)" },
];

// ─── Sub-components ──────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; color: string; bg: string; border: string }> = {
    PENDING:            { label: 'En attente', color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
    PENDING_VALIDATION: { label: 'En attente', color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
    VALIDATED:          { label: 'Validée',    color: '#059669', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)' },
    IN_PROGRESS:        { label: 'En cours',   color: '#2563EB', bg: 'var(--bg-eff6ff, #EFF6FF)', border: 'var(--bd-bfdbfe, #BFDBFE)' },
    APPROVED:           { label: 'Approuvé',   color: '#059669', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)' },
    COMPLETED:          { label: 'Terminé',    color: '#7C3AED', bg: 'var(--bg-f5f3ff, #F5F3FF)', border: 'var(--bd-ddd6fe, #DDD6FE)' },
    SUSPENDED:          { label: 'Suspendu',   color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
    CANCELLED:          { label: 'Annulé',     color: '#DC2626', bg: 'var(--bg-fef2f2, #FEF2F2)', border: 'var(--bd-fecaca, #FECACA)' },
    UNDER_REVIEW:       { label: 'À valider',        color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
    MEMBER_APPROVAL_PENDING: { label: 'Vote des membres', color: '#2563EB', bg: 'var(--bg-eff6ff, #EFF6FF)', border: 'var(--bd-bfdbfe, #BFDBFE)' },
    ON_HOLD:            { label: 'Suspendu',         color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
    PROPOSED:           { label: 'Proposé',    color: '#6B7280', bg: 'var(--bg-f3f4f6, #F3F4F6)', border: 'var(--bd-e5e7eb, #E5E7EB)' },
    DRAFT:              { label: 'Brouillon',  color: '#6B7280', bg: 'var(--bg-f3f4f6, #F3F4F6)', border: 'var(--bd-e5e7eb, #E5E7EB)' },
    PUBLISHED:          { label: 'Publié',     color: '#059669', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)' },
    ARCHIVED:           { label: 'Archivé',    color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
    REJECTED:           { label: 'Rejetée',    color: '#DC2626', bg: 'var(--bg-fef2f2, #FEF2F2)', border: 'var(--bd-fecaca, #FECACA)' },
  };
  const s = map[status] ?? { label: status, color: '#6B7280', bg: 'var(--bg-f3f4f6, #F3F4F6)', border: 'var(--bd-e5e7eb, #E5E7EB)' };
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: '0.25rem',
      fontSize: '0.68rem', fontWeight: 700,
      color: s.color, background: s.bg,
      border: `1px solid ${s.border}`,
      borderRadius: 99, padding: '0.18rem 0.58rem', whiteSpace: 'nowrap',
    }}>
      <span style={{ width: 5, height: 5, borderRadius: '50%', background: s.color, flexShrink: 0 }} />
      {s.label}
    </span>
  );
}

function EmptyRow({ cols, label }: { cols: number; label: string }) {
  return (
    <tr>
      <td colSpan={cols} style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--fg-9ca3af, #9CA3AF)', fontSize: '0.78rem' }}>
        {label}
      </td>
    </tr>
  );
}

// ─── Modals ──────────────────────────────────────────────────────────────────

function BalancesModal({
  currency,
  balances,
  onClose
}: {
  currency: string;
  balances?: { id: string; name: string; balance: number; currency: string }[];
  onClose: () => void;
}) {
  const label = FIXED_CURRENCIES.find(c => c.cur === currency)?.label ?? `Soldes — ${currency}`;
  return (
    <>
      <div
        style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.45)", backdropFilter: "blur(4px)", zIndex: 100 }}
        onClick={onClose}
      />
      <div style={{
        position: "fixed", top: "50%", left: "50%", transform: "translate(-50%,-50%)",
        zIndex: 101, background: "rgb(var(--bgc-253-253-255, 253 253 255) / .98)", backdropFilter: "blur(18px)",
        borderRadius: 22, padding: "clamp(1.5rem,4vw,2rem)",
        width: "min(480px,calc(100vw - 2rem))",
        border: "1px solid rgba(37,99,235,.15)",
        boxShadow: "0 24px 60px rgba(37,99,235,.12)",
        maxHeight: "85vh", overflowY: "auto"
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
          <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: "1.4rem", fontWeight: 700, color: "var(--fg-111827, #111827)", margin: 0 }}>
            {label}
          </h2>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--fg-9ca3af, #9CA3AF)" }}>
            <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
          {!balances || balances.length === 0 ? (
            <div style={{ textAlign: "center", padding: "2rem", color: "var(--fg-9ca3af, #9CA3AF)", fontSize: "0.85rem" }}>
              <div style={{ fontSize: "2rem", marginBottom: "0.5rem" }}>🏦</div>
              Aucune antenne n&apos;utilise cette devise pour le moment.
            </div>
          ) : (
            balances.map((b) => (
              <div key={b.id} style={{
                display: "flex", justifyContent: "space-between", alignItems: "center",
                padding: "0.9rem 1.1rem", background: "var(--bg-f9fafb, #F9FAFB)", borderRadius: 14,
                border: "1px solid var(--bd-f3f4f6, #F3F4F6)"
              }}>
                <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--fg-374151, #374151)" }}>{b.name}</div>
                <div style={{ fontFamily: "'DM Mono', monospace", fontSize: "0.95rem", fontWeight: 800, color: "var(--fg-1d4ed8, #1D4ED8)" }}>
                  {formatCurrency(b.balance, b.currency || currency)}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
}

function AccountDetailModal({ user, onClose }: { user: PendingAccount; onClose: () => void }) {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', background: 'rgba(15,23,42,.45)', backdropFilter: 'blur(4px)', animation: 'fadein 0.2s ease' }} onClick={onClose}>
      <div style={{ width: '100%', maxWidth: 420, background: 'var(--bg-ffffff, #fff)', borderRadius: 22, padding: '1.5rem', boxShadow: '0 24px 60px rgba(0,0,0,0.18)' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem' }}>
          <div className="ad-user-cell" style={{ gap: '1rem' }}>
            <div className="ad-avatar" style={{ width: 48, height: 48, fontSize: '1.1rem' }}>{getInitials(user.firstName, user.lastName)}</div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: 'var(--fg-111827, #111827)' }}>{user.firstName} {user.lastName}</h2>
              <div style={{ fontSize: '0.85rem', color: 'var(--fg-6b7280, #6B7280)', marginTop: '0.2rem' }}>{user.email}</div>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'var(--bg-f3f4f6, #F3F4F6)', border: 'none', cursor: 'pointer', color: 'var(--fg-6b7280, #6B7280)', width: 32, height: 32, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.75rem', borderBottom: '1px solid var(--bd-f3f4f6, #F3F4F6)' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--fg-9ca3af, #9CA3AF)', textTransform: 'uppercase' }}>Statut</span>
            <StatusBadge status="PENDING" />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.75rem', borderBottom: '1px solid var(--bd-f3f4f6, #F3F4F6)' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--fg-9ca3af, #9CA3AF)', textTransform: 'uppercase' }}>Date d&apos;inscription</span>
            <span style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--fg-374151, #374151)' }}>{new Date(user.createdAt).toLocaleDateString(appLocale(), { day: 'numeric', month: 'long', year: 'numeric' })}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── AJOUTÉ : carte "Membres en retard" cliquable → nom, prénom, montant ────
function LateMembersModal({
  members,
  pricing,
  onClose,
}: {
  members: LateMemberEntry[];
  pricing: PricingMap | null;
  onClose: () => void;
}) {
  return (
    <>
      <div
        style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.45)", backdropFilter: "blur(4px)", zIndex: 100 }}
        onClick={onClose}
      />
      <div style={{
        position: "fixed", top: "50%", left: "50%", transform: "translate(-50%,-50%)",
        zIndex: 101, background: "rgb(var(--bgc-253-253-255, 253 253 255) / .98)", backdropFilter: "blur(18px)",
        borderRadius: 22, padding: "clamp(1.5rem,4vw,2rem)",
        width: "min(480px,calc(100vw - 2rem))",
        border: "1px solid rgba(220,38,38,.15)",
        boxShadow: "0 24px 60px rgba(220,38,38,.12)",
        maxHeight: "85vh", overflowY: "auto"
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.5rem" }}>
          <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: "1.4rem", fontWeight: 700, color: "var(--fg-111827, #111827)", margin: 0 }}>
            Membres en retard
          </h2>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--fg-9ca3af, #9CA3AF)" }}>
            <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
          {members.length === 0 ? (
            <div style={{ textAlign: "center", padding: "2rem", color: "var(--fg-9ca3af, #9CA3AF)", fontSize: "0.85rem" }}>
              <div style={{ fontSize: "2rem", marginBottom: "0.5rem" }}>🎉</div>
              Aucun retardataire pour le moment.
            </div>
          ) : (
            members.map((m) => {
              const currency = m.currency || 'GNF';
              const monthly = pricing?.[currency]?.monthlyQuota ?? 0;
              const months = m.lateMonths ?? 0;
              const montant = months * monthly;
              return (
                <div key={m.id} style={{
                  display: "flex", justifyContent: "space-between", alignItems: "center",
                  padding: "0.9rem 1.1rem", background: "var(--bg-fef2f2, #FEF2F2)", borderRadius: 14,
                  border: "1px solid var(--bd-fecaca, #FECACA)"
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                    <div className="ad-avatar" style={{ background: 'linear-gradient(135deg,#DC2626,#F87171)' }}>{getInitials(m.firstName, m.lastName)}</div>
                    <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--fg-374151, #374151)" }}>{m.firstName} {m.lastName}</div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--fg-dc2626, #DC2626)' }}>{months > 0 ? `${months} mois` : '—'}</div>
                    <div style={{ fontFamily: "'DM Mono', monospace", fontSize: "0.9rem", fontWeight: 800, color: "var(--fg-991b1b, #991B1B)" }}>
                      {monthly > 0 ? formatCurrency(montant, currency) : '—'}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </>
  );
}

// ── AJOUTÉ : détail projet — même comportement que membre/super-admin ──────
function ProjectDetailModal({ project, onClose }: { project: ExtendedCarouselProject; onClose: () => void }) {
  const cfg = dashboardStatusStyle(project.status || 'DRAFT');
  const planned = project.budgetPlanned ?? project.budgetAmount ?? 0;
  const spent   = project.budgetSpent   ?? project.amountSpent  ?? 0;
  const pct     = planned > 0 ? Math.min((spent / planned) * 100, 100) : 0;
  const over    = spent > planned && planned > 0;

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(15,23,42,.45)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.25rem' }} onClick={onClose}>
      <div style={{ width: '100%', maxWidth: 500, background: 'var(--bg-ffffff, #fff)', borderRadius: 24, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 32px 72px rgba(0,0,0,0.18)' }} onClick={e => e.stopPropagation()}>
        <div style={{ height: 4, background: cfg.bar, borderRadius: '24px 24px 0 0' }} />
        <div style={{ padding: '1.1rem 1.3rem 0.8rem', borderBottom: '1px solid var(--bd-f3f4f6, #F3F4F6)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.7rem' }}>
          <div style={{ flex: 1 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', fontSize: '0.62rem', fontWeight: 700, color: cfg.color, background: cfg.bg, border: `1px solid ${cfg.border}`, borderRadius: 99, padding: '0.18rem 0.5rem', marginBottom: '0.45rem' }}>
              <span style={{ width: 4, height: 4, borderRadius: '50%', background: cfg.color }} />{cfg.label}
            </span>
            <h2 style={{ fontFamily: "'Cormorant Garamond',serif", fontSize: '1.35rem', fontWeight: 600, color: 'var(--fg-111827, #111827)', margin: 0, lineHeight: 1.25 }}>{project.title}</h2>
          </div>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--bg-f3f4f6, #F3F4F6)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg-6b7280, #6B7280)', flexShrink: 0 }}>
            <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" /></svg>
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

// ── AJOUTÉ : détail actualité — même comportement que membre/super-admin ───
function ContentDetailModal({ content, onClose }: { content: ContentPost; onClose: () => void }) {
  const STATUS_CFG: Record<string, { label: string; color: string; bg: string; border: string }> = {
    PUBLISHED: { label: 'Publié',    color: '#059669', bg: 'var(--bg-ecfdf5, #ECFDF5)', border: 'var(--bd-a7f3d0, #A7F3D0)' },
    DRAFT:     { label: 'Brouillon', color: '#6B7280', bg: 'var(--bg-f3f4f6, #F3F4F6)', border: 'var(--bd-e5e7eb, #E5E7EB)' },
    ARCHIVED:  { label: 'Archivé',   color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)' },
  };
  const cfg = STATUS_CFG[content.status] ?? STATUS_CFG['PUBLISHED'];

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 500, background: 'rgba(15,23,42,.45)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.25rem' }} onClick={onClose}>
      <div style={{ width: '100%', maxWidth: 520, background: 'var(--bg-ffffff, #fff)', borderRadius: 24, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 32px 72px rgba(0,0,0,0.18)' }} onClick={e => e.stopPropagation()}>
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
            <svg width="13" height="13" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
        <div style={{ padding: '1.1rem 1.3rem 1.5rem' }}>
          {content.body ? (
            <div style={{ fontSize: '0.88rem', color: 'var(--fg-374151, #374151)', lineHeight: 1.75, whiteSpace: 'pre-wrap', fontFamily: "'DM Sans', sans-serif" }}>{content.body}</div>
          ) : (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--fg-9ca3af, #9CA3AF)', fontSize: '0.85rem' }}><div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>📄</div>Aucun contenu disponible pour le moment.</div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function AntennaAdminDashboard() {
  const router = useRouter(); // Injection du routeur pour les liens cliquables
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedCurrency, setSelectedCurrency] = useState<string | null>(null);
  const [selectedAccount, setSelectedAccount] = useState<PendingAccount | null>(null);

  // ── AJOUTÉ : harmonisation avec les dashboards super-admin/membre ────────
  const [lateMembers, setLateMembers] = useState<LateMemberEntry[]>([]);
  const [showLateMembersModal, setShowLateMembersModal] = useState(false);
  const [projectsInProgress, setProjectsInProgress] = useState<ExtendedCarouselProject[]>([]);
  const [latestContents, setLatestContents] = useState<ContentPost[]>([]);
  const [pricing, setPricing] = useState<PricingMap | null>(null);
  // ── AJOUTÉ : sélection pour les nouveaux panneaux "Projets en cours" /
  //   "Informations récentes" (défilement horizontal).
  const [selectedProject, setSelectedProject] = useState<ExtendedCarouselProject | null>(null);
  const [selectedContent, setSelectedContent] = useState<ContentPost | null>(null);
  // 🔥 AJOUT (v3.4) : nombre de propositions de projet encore en attente
  // d'une décision (SUBMITTED/UNDER_REVIEW), pour le bandeau "Actions requises".
  const [pendingProposalsCount, setPendingProposalsCount] = useState(0);
  // 🔥 AJOUT (v3.5) : nombre de virements inter-antennes en attente de
  // validation par cette antenne, même bandeau.
  const [pendingTransfersCount, setPendingTransfersCount] = useState(0);

  useEffect(() => {
    let isMounted = true;
    void (async () => {
      try {
        const res = await api.dashboardAntennaAdmin();
        if (isMounted) setData(res as unknown as DashboardData);
      } catch (err) {
        if (isMounted) setError(err instanceof Error ? err.message : "Erreur chargement dashboard");
      }
    })();
    return () => { isMounted = false; };
  }, []);

  // ── AJOUTÉ : retardataires + carrousel projets/actus + propositions en
  //   attente + virements en attente, en parallèle du dashboard principal
  //   (n'affecte pas son état de chargement/erreur).
  useEffect(() => {
    let isMounted = true;
    void (async () => {
      const [lateRes, projectsRes, contentsRes, pricingRes, proposalsRes, transfersRes] = await Promise.allSettled([
        // listLateMembersOver3Months (/admin/late-members) est l'endpoint
        // dédié à l'admin d'antenne — seuil réel désormais 1 mois côté
        // backend (admin.service.ts).
        api.listLateMembersOver3Months({ page: 1, pageSize: 50 }),
        api.listProjectsForMembers({ page: 1, pageSize: 6 }),
        api.listContentsForMembers({ page: 1, pageSize: 5 }),
        api.getAssociationPricing(),
        // 🔥 AJOUT (v3.4) : même endpoint que admin/project-proposals/page.tsx
        // (déjà scopé à l'antenne de l'admin), pour compter les propositions
        // encore en attente d'une décision.
        api.listProjectProposals({ page: 1, pageSize: 100 }),
        // 🔥 AJOUT (v3.5) : virements reçus par l'antenne de l'admin, encore
        // en attente de validation — même endpoint que admin/transfers/page.tsx.
        api.getTransfersReceived({ page: 1, pageSize: 1, status: 'PENDING_VALIDATION' }),
      ]);
      if (!isMounted) return;

      if (lateRes.status === 'fulfilled') {
        setLateMembers(((lateRes.value as { items?: LateMemberEntry[] })?.items ?? []) as LateMemberEntry[]);
      }
      if (projectsRes.status === 'fulfilled') {
        const rawItems = projectsRes.value.items as unknown as RawApiProject[];
        setProjectsInProgress(
          rawItems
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
            })) as ExtendedCarouselProject[]
        );
      }
      if (contentsRes.status === 'fulfilled') {
        setLatestContents((contentsRes.value.items as ContentPost[]).slice(0, 5));
      }
      if (pricingRes.status === 'fulfilled') {
        setPricing(pricingRes.value as PricingMap);
      }
      if (proposalsRes.status === 'fulfilled') {
        const proposalItems = (proposalsRes.value.items ?? []) as unknown as ProposalPendingEntry[];
        const count = proposalItems.filter(
          (p) => p.status === 'SUBMITTED' || p.status === 'UNDER_REVIEW',
        ).length;
        setPendingProposalsCount(count);
      }
      if (transfersRes.status === 'fulfilled') {
        setPendingTransfersCount(transfersRes.value.total ?? 0);
      }
    })();
    return () => { isMounted = false; };
  }, []);

  // Grouper les soldes par devise
  const currencyGroups = useMemo(() => {
    if (!data?.antennaBalances) return {} as Record<string, { total: number; antennas: { id: string; name: string; balance: number; currency: string }[] }>;
    return data.antennaBalances.reduce((acc, curr) => {
      const cur = curr.currency || "GNF";
      if (!acc[cur]) acc[cur] = { total: 0, antennas: [] };
      acc[cur].total += curr.balance;
      acc[cur].antennas.push(curr);
      return acc;
    }, {} as Record<string, { total: number; antennas: { id: string; name: string; balance: number; currency: string }[] }>);
  }, [data]);

  // 4 cartes fixes de soldes
  const currencyCards: StatCard[] = FIXED_CURRENCIES.map(({ cur, label, color, bg }) => {
    const group = currencyGroups[cur] ?? { total: 0, antennas: [] };
    const antennaCount = group.antennas.length;
    return {
      label,
      value: formatCurrency(group.total, cur),
      icon: (
        <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3" />
        </svg>
      ),
      color, bg,
      sub: antennaCount > 0
        ? `${antennaCount} antenne${antennaCount > 1 ? "s" : ""} · Clic pour détails`
        : "Aucune antenne · Clic pour détails",
      clickable: true,
      onClick: () => setSelectedCurrency(cur),
      spanClass: "ad-span-1",
    };
  });

  const stats: StatCard[] = data ? [
    {
      label: "Membres de l'antenne",
      value: data.stats.members,
      icon: (
        <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
      color: "#2563EB", bg: "var(--bg-eff6ff, #EFF6FF)", sub: "Membres actifs", trendUp: true, spanClass: "ad-span-1",
    },
    {
      label: "Adhésions en attente",
      value: data.stats.pendingApprovals,
      icon: (
        <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
      color: "#D97706", bg: "var(--bg-fffbeb, #FFFBEB)", sub: "À traiter",
      urgent: data.stats.pendingApprovals > 0, spanClass: "ad-span-1",
    },
    {
      label: "Cotisations à valider",
      value: data.stats.pendingContributions,
      icon: (
        <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
        </svg>
      ),
      color: "#7C3AED", bg: "var(--bg-f5f3ff, #F5F3FF)", sub: "En attente", spanClass: "ad-span-1",
    },
    ...currencyCards,
    {
      label: "Projets actifs",
      value: data.stats.activeProjects,
      icon: (
        <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 012-2h2a2 2 0 012 2" />
        </svg>
      ),
      color: "#0891B2", bg: "var(--bg-ecfeff, #ECFEFF)", sub: "En cours", spanClass: "ad-span-1",
    },
    {
      label: "Taux de cotisation",
      // 🔥 CORRIGÉ (12/08) : reflète réellement la proportion de membres à
      // jour (membres - lateMembers.length), et non plus les comptes non
      // en attente d'approbation (métrique différente, sans rapport avec le
      // paiement). lateMembers déjà chargé pour la carte "Retard".
      value: data.stats.members > 0
        ? `${Math.max(0, Math.round(((data.stats.members - lateMembers.length) / data.stats.members) * 100))}%`
        : "—",
      icon: (
        <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z" />
        </svg>
      ),
      color: "#BE185D", bg: "var(--bg-fdf2f8, #FDF2F8)", sub: "Membres à jour", spanClass: "ad-span-1",
    },
    // ── AJOUTÉ : carte "Retard" cliquable (voir LateMembersModal) ──
    {
      label: "Retard",
      value: lateMembers.length,
      icon: (
        <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
      ),
      color: lateMembers.length > 0 ? "#DC2626" : "#059669",
      bg: lateMembers.length > 0 ? "var(--bg-fef2f2, #FEF2F2)" : "var(--bg-ecfdf5, #ECFDF5)",
      sub: lateMembers.length > 0 ? "Retardataires · Clic pour détails" : "Aucun retardataire",
      urgent: lateMembers.length > 0,
      clickable: true,
      onClick: () => setShowLateMembersModal(true),
      spanClass: "ad-span-1",
    },
  ] : [];

  const recentContributions = data?.recentPendingContributions ?? [];
  const defaultCurrency = data?.stats.currency || 'GNF';

  // 🔥 AJOUT : items du bandeau "Actions requises" — regroupe
  // adhésions/cotisations/propositions/virements en attente. Vide tant que
  // `data` n'est pas chargé ; le composant lui-même n'affiche rien si tous
  // les compteurs sont à 0.
  const pendingActionItems: PendingActionItem[] = useMemo(() => {
    if (!data) return [];
    return [
      {
        id: 'approvals',
        label: data.stats.pendingApprovals > 1 ? 'Adhésions à valider' : 'Adhésion à valider',
        count: data.stats.pendingApprovals,
        color: '#D97706', bg: 'var(--bg-fffbeb, #FFFBEB)', border: 'var(--bd-fde68a, #FDE68A)',
        icon: (
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
          </svg>
        ),
        onClick: () => router.push('/admin/approvals'),
      },
      {
        id: 'contributions',
        label: data.stats.pendingContributions > 1 ? 'Cotisations à valider' : 'Cotisation à valider',
        count: data.stats.pendingContributions,
        color: '#7C3AED', bg: 'var(--bg-f5f3ff, #F5F3FF)', border: 'var(--bd-ddd6fe, #DDD6FE)',
        icon: (
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        ),
        onClick: () => router.push('/admin/contributions'),
      },
      {
        id: 'proposals',
        label: pendingProposalsCount > 1 ? 'Propositions de projet à examiner' : 'Proposition de projet à examiner',
        count: pendingProposalsCount,
        color: '#DC2626', bg: 'var(--bg-fef2f2, #FEF2F2)', border: 'var(--bd-fecaca, #FECACA)',
        icon: (
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 21h6M12 3a6 6 0 016 6c0 2.22-1.2 4.16-3 5.2V17a1 1 0 01-1 1H10a1 1 0 01-1-1v-2.8C7.2 13.16 6 11.22 6 9a6 6 0 016-6z" />
          </svg>
        ),
        onClick: () => router.push('/admin/project-proposals'),
      },
      // 🔥 AJOUT (v3.5)
      {
        id: 'transfers',
        label: pendingTransfersCount > 1 ? 'Virements à valider' : 'Virement à valider',
        count: pendingTransfersCount,
        color: '#0E7490', bg: 'var(--bg-ecfeff, #ECFEFF)', border: 'var(--bd-a5f3fc, #A5F3FC)',
        icon: (
          <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
        ),
        onClick: () => router.push('/admin/transfers'),
      },
    ];
  }, [data, pendingProposalsCount, pendingTransfersCount, router]);

  return (
    <AppShell title="Tableau de bord">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600&family=DM+Sans:wght@300;400;500;600;700;800&display=swap');
        .ad-wrap{font-family:'DM Sans',sans-serif;padding:clamp(1.25rem,3vw,2rem);max-width:1280px;margin:0 auto}
        .ad-page-header{display:flex;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;gap:1rem;margin-bottom:2rem;padding-bottom:1.5rem;border-bottom:1px solid rgba(37,99,235,0.10);opacity:0;transform:translateY(12px);animation:fadein .5s .05s cubic-bezier(.22,1,.36,1) forwards}
        .ad-eyebrow{font-size:.68rem;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--fg-2563eb, #2563EB);margin-bottom:.35rem;display:flex;align-items:center;gap:.4rem}
        .ad-eyebrow-dot{width:6px;height:6px;background:#3B82F6;border-radius:50%;animation:pulse-dot 2s ease-in-out infinite}
        @keyframes pulse-dot{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.4;transform:scale(.8)}}
        .ad-page-title{font-family:'Cormorant Garamond',serif;font-size:clamp(1.55rem,3vw,2rem);font-weight:700;color:var(--fg-111827, #111827);letter-spacing:-.02em;line-height:1.15}
        .ad-page-title span{background:linear-gradient(135deg,#1D4ED8,#3B82F6);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text}
        .ad-date{font-size:.78rem;font-weight:600;color:var(--fg-6b7280, #6B7280);background:rgba(37,99,235,.05);border:1px solid rgba(37,99,235,.12);border-radius:8px;padding:.45rem .85rem;white-space:nowrap}

        /* ── Stats Grids ── */
        .ad-stats-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0.85rem; margin-bottom: 1.75rem; }

        .ad-section-label{font-size:.65rem;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--fg-9ca3af, #9CA3AF);margin:0 0 .65rem;display:flex;align-items:center;gap:.5rem;width:100%}
        .ad-section-label::after{content:'';flex:1;height:1px;background:rgba(0,0,0,.06)}

        /* CARTES CENTRÉES */
        .ad-stat-card {
            background:rgb(var(--bgc-253-253-255, 253 253 255) / .9); backdrop-filter:blur(12px); border-radius:18px; padding:1.4rem 1.15rem;
            border:1px solid rgba(37,99,235,.10); box-shadow:0 2px 12px rgba(37,99,235,.05),0 0 0 1px rgba(255,255,255,.8) inset;
            position:relative; overflow:hidden; opacity:0; transform:translateY(16px);
            animation:fadein .5s cubic-bezier(.22,1,.36,1) forwards; transition:transform .2s,box-shadow .2s;
            display: flex; flex-direction: column; align-items: center; text-align: center;
        }
        .ad-stat-clickable{cursor:pointer}
        .ad-stat-clickable:hover{transform:translateY(-3px) scale(1.01);box-shadow:0 12px 24px rgba(37,99,235,.12),0 0 0 1px rgba(255,255,255,.9) inset}
        .ad-stat-card:not(.ad-stat-clickable):hover{transform:translateY(-2px);box-shadow:0 8px 24px rgba(37,99,235,.10),0 0 0 1px rgba(255,255,255,.9) inset}
        .ad-stat-card.urgent::after{content:'';position:absolute;inset:0;border-radius:18px;border:1.5px solid currentColor;pointer-events:none;animation:urgentborder 2s ease-in-out infinite}
        @keyframes urgentborder{0%,100%{opacity:.4}50%{opacity:1}}

        .ad-stat-currency{border-color:rgba(5,150,105,.15);background:linear-gradient(135deg,rgb(var(--bgc-240-253-244, 240 253 244) / .9),rgb(var(--bgc-253-253-255, 253 253 255) / .9))}

        /* NOUVEAU LAYOUT CENTRÉ POUR LE HAUT DE CARTE */
        .ad-stat-top {
            display: flex; flex-direction: column; align-items: center; gap: 0.5rem; margin-bottom: 0.8rem; width: 100%;
        }
        .ad-stat-label {
            font-size:.68rem; font-weight:800; letter-spacing:.08em; text-transform:uppercase;
            color:var(--fg-6b7280, #6B7280); line-height:1.4; max-width:100%; text-align: center;
        }
        .ad-stat-icon {
            width:38px; height:38px; border-radius:10px; display:flex; align-items:center; justify-content:center; flex-shrink:0;
            margin-bottom: 0.2rem;
        }
        .ad-stat-value {
            font-family:'Cormorant Garamond',serif; font-size:2rem; font-weight:700; color:var(--fg-111827, #111827);
            letter-spacing:-.03em; line-height:1; margin-bottom:.4rem; word-break:break-word; text-align: center;
        }
        .ad-stat-sub {
            font-size:.7rem; font-weight:600; color:var(--fg-6b7280, #6B7280); display:flex; align-items:center; justify-content: center; gap:.3rem;
        }
        .ad-stat-sub.up{color:var(--fg-059669, #059669)}

        @media(max-width:900px){
          .ad-stats-grid { grid-template-columns: repeat(3, 1fr); gap: 0.7rem; }
        }

        /* Responsive Mobile Centré avec 3 colonnes forcées */
        @media(max-width:768px){
          .ad-stats-grid { grid-template-columns: repeat(3, 1fr); gap: 0.4rem; }
          .ad-stat-card { padding: 0.85rem 0.3rem !important; border-radius: 12px !important; }
          .ad-stat-value { font-size: 1.15rem !important; margin-bottom: 0.2rem !important; }
          .ad-stat-label { font-size: 0.5rem !important; letter-spacing: 0 !important; line-height: 1.2 !important; }
          .ad-stat-sub   { font-size: 0.55rem !important; gap: 0.15rem !important; }
          .ad-stat-icon  { width: 28px !important; height: 28px !important; border-radius: 7px !important; }
          .ad-stat-icon svg { width: 14px; height: 14px; }
          .ad-stat-top { gap: 0.25rem !important; margin-bottom: 0.4rem !important; }
        }

        .ad-bottom{display:grid;grid-template-columns:1fr 1fr;gap:1rem}
        @media(max-width:768px){.ad-bottom{grid-template-columns:1fr}}
        /* 🔥 AJOUT : panneau plein-largeur (même pattern que sa-panel-full côté super-admin) */
        .ad-panel-full{grid-column:span 2}
        @media(max-width:768px){.ad-panel-full{grid-column:span 1}}
        .ad-panel{background:rgb(var(--bgc-253-253-255, 253 253 255) / .9);backdrop-filter:blur(12px);border-radius:20px;border:1px solid rgba(37,99,235,.10);box-shadow:0 2px 12px rgba(37,99,235,.05),0 0 0 1px rgba(255,255,255,.8) inset;overflow:hidden;opacity:0;animation:fadein .5s .3s cubic-bezier(.22,1,.36,1) forwards}
        .ad-panel-header{display:flex;align-items:center;justify-content:space-between;padding:1.15rem 1.4rem;border-bottom:1px solid rgba(37,99,235,.08)}
        .ad-panel-title{font-size:.78rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--fg-374151, #374151);display:flex;align-items:center;gap:.5rem}
        .ad-panel-icon{width:28px;height:28px;background:var(--bg-eff6ff, #EFF6FF);border-radius:8px;display:flex;align-items:center;justify-content:center;color:var(--fg-2563eb, #2563EB)}
        .ad-panel-badge{font-size:.68rem;font-weight:800;padding:.2rem .6rem;border-radius:99px;background:var(--bg-fef3c7, #FEF3C7);color:var(--fg-92400e, #92400E);border:1px solid var(--bd-fde68a, #FDE68A)}
        /* 🔥 CORRIGÉ (12/08) : overflow-x:auto — sans ça, .ad-panel (overflow:
           hidden, pour les coins arrondis) tronquait net toute table plus
           large que le panneau sur écran étroit (ex. colonne "Statut" coupée
           dans "Cotisations récentes"/"Demandes d'adhésion"). La table scrolle
           désormais horizontalement dans son propre conteneur au lieu d'être
           coupée par le parent. */
        .ad-panel-body{padding:.5rem 0;overflow-x:auto}
        
        /* ── Tables Modernes ── */
        .ad-table { width: 100%; border-collapse: collapse; }
        .ad-table thead tr { border-bottom: 1px solid rgba(37,99,235,0.08); }
        .ad-table thead th { padding: 0.6rem 1.2rem; font-size: 0.63rem; font-weight: 800; letter-spacing: 0.09em; text-transform: uppercase; color: var(--fg-9ca3af, #9CA3AF); text-align: left; white-space: nowrap; }
        .ad-table tbody tr { border-bottom: 1px solid rgba(37,99,235,0.05); transition: background 0.15s; }
        .ad-table tbody tr:last-child { border-bottom: none; }
        .ad-row-clickable { cursor: pointer; -webkit-tap-highlight-color: transparent; }
        .ad-row-clickable:hover { background: rgba(37,99,235,0.04) !important; }
        .ad-row-clickable:active { background: rgba(37,99,235,0.08) !important; }
        .ad-table td { padding: 0.65rem 1.2rem; font-size: 0.79rem; color: var(--fg-374151, #374151); font-weight: 500; vertical-align: middle; }
        .ad-table td.muted { color: var(--fg-9ca3af, #9CA3AF); font-size: 0.72rem; }
        .ad-table td.mono { font-family: 'Cormorant Garamond', serif; font-size: 0.98rem; font-weight: 700; color: var(--fg-111827, #111827); }
        
        .ad-user-cell { display: flex; align-items: center; gap: 0.55rem; }
        .ad-avatar { width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 0.65rem; font-weight: 800; color: white; flex-shrink: 0; background: linear-gradient(135deg, #2563EB, #3B82F6); }
        .ad-member-name { font-size: 0.8rem; font-weight: 700; color: var(--fg-111827, #111827); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .ad-member-email { font-size: 0.68rem; color: var(--fg-9ca3af, #9CA3AF); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

        /* 🔥 AJOUT : badge motif (table "Cotisations récentes"), même pattern que mb-motif-badge côté membre */
        .ad-motif-badge { display: inline-flex; align-items: center; gap: 0.28rem; font-size: 0.68rem; font-weight: 600; border-radius: 99px; padding: 0.18rem 0.55rem; white-space: nowrap; max-width: 100%; }

        .hide-desktop { display: none !important; }
        
        @media(max-width:768px){
          .hide-mobile { display: none !important; }
          .hide-desktop { display: block !important; }
          .ad-table th { padding: 0.5rem 0.6rem; font-size: 0.55rem; }
          .ad-table td { padding: 0.6rem 0.6rem; font-size: 0.7rem; }
          .ad-panel-header { padding: 1rem; }
        }

        .ad-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:2.5rem 1rem;gap:.6rem;color:var(--fg-9ca3af, #9CA3AF)}
        .ad-empty-icon{width:44px;height:44px;background:var(--bg-f9fafb, #F9FAFB);border-radius:50%;display:flex;align-items:center;justify-content:center;margin-bottom:.25rem}
        .ad-empty p{font-size:.82rem;font-weight:600}
        .ad-alert-item{display:flex;gap:.85rem;align-items:flex-start;padding:1rem 1.4rem;border-bottom:1px solid rgba(37,99,235,.06);transition:background .18s}
        .ad-alert-item:last-child{border-bottom:none}
        .ad-alert-item:hover{background:rgba(37,99,235,.02)}
        .ad-alert-dot{width:8px;height:8px;border-radius:50%;margin-top:5px;flex-shrink:0}
        .ad-alert-title{font-size:.82rem;font-weight:700;color:var(--fg-111827, #111827);margin-bottom:.2rem}
        .ad-alert-desc{font-size:.76rem;color:var(--fg-6b7280, #6B7280);line-height:1.55;font-weight:500}
        .ad-alert-action{display:inline-flex;align-items:center;gap:.3rem;margin-top:.5rem;font-size:.73rem;font-weight:800;color:var(--fg-2563eb, #2563EB);cursor:pointer;transition:gap .2s;background:none;border:none;padding:0;font-family:'DM Sans',sans-serif}
        .ad-alert-action:hover{gap:.5rem}
        .ad-loader{display:flex;flex-direction:column;align-items:center;gap:1rem;color:var(--fg-6b7280, #6B7280);font-size:.82rem;font-weight:600}
        .ad-loader-ring{width:40px;height:40px;border:3px solid rgba(37,99,235,.1);border-top-color:#2563EB;border-radius:50%;animation:spin .8s linear infinite}
        .ad-error{display:flex;align-items:center;gap:.6rem;padding:1rem 1.25rem;background:rgba(185,28,28,.06);border:1px solid rgba(185,28,28,.18);border-radius:14px;color:var(--fg-b91c1c, #B91C1C);font-size:.82rem;font-weight:700;margin-bottom:1.5rem}
        @keyframes spin{to{transform:rotate(360deg)}}
        @keyframes fadein{to{opacity:1;transform:translateY(0)}}

        /* ── AJOUTÉ : carrousel (projets + actualités, avec photos) ── */
        .ad-carousel-wrap { opacity: 0; animation: fadein .5s .32s cubic-bezier(.22,1,.36,1) forwards; margin-bottom: 1.5rem; }

        /* ── AJOUTÉ : panneaux "Projets en cours" / "Informations récentes"
           en défilement horizontal — même comportement que membre/super-admin. ── */
        .ad-cards-viewport { overflow: hidden; width: 100%; padding: 1.1rem 0; position: relative; }
        .ad-cards-track { display: flex; gap: 1rem; width: max-content; padding: 0 1.3rem; animation: adPanCards 18s ease-in-out infinite alternate; }
        .ad-cards-track:hover, .ad-cards-track:active { animation-play-state: paused; }
        @keyframes adPanCards { 0%, 5% { transform: translateX(0); } 95%, 100% { transform: translateX(calc(-100% + 100vw - 3rem)); } }
        @media (min-width: 1024px) { .ad-cards-track { animation: none; flex-wrap: wrap; width: 100%; } }
        .ad-true-card { min-width: 230px; max-width: 260px; flex: 0 0 auto; min-height: 170px; border-radius: 16px; padding: 1rem 1.15rem; display: flex; flex-direction: column; gap: 0.6rem; border: 1px solid rgba(255,255,255,0.6); box-shadow: 0 4px 15px rgba(0,0,0,0.05); position: relative; cursor: pointer; transition: transform 0.2s, box-shadow 0.2s; }
        .ad-true-card:hover { transform: translateY(-4px); box-shadow: 0 8px 25px rgba(0,0,0,0.08); }
        .ad-tc-proj { background: linear-gradient(135deg, var(--bg-eff6ff, #EFF6FF) 0%, var(--bg-dbeafe, #DBEAFE) 100%); border-color: var(--bd-bfdbfe, #BFDBFE); }
        .ad-tc-news { background: linear-gradient(135deg, var(--bg-ecfdf5, #ECFDF5) 0%, var(--bg-d1fae5, #D1FAE5) 100%); border-color: var(--bd-a7f3d0, #A7F3D0); }
        .ad-tc-title { font-size: 0.92rem; font-weight: 800; color: var(--fg-111827, #111827); line-height: 1.3; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
        .ad-tc-meta { font-size: 0.7rem; color: var(--fg-4b5563, #4B5563); font-weight: 500; display: flex; align-items: center; gap: 0.4rem; margin-top: auto; }
        .ad-tc-btn { font-size: 0.63rem; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; margin-top: 0.35rem; }
      `}</style>

      {error && (
        <div className="ad-wrap" style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div className="ad-error">
            <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0 }}>
              <circle cx="12" cy="12" r="10"/><path strokeLinecap="round" d="M12 8v4m0 4h.01"/>
            </svg>
            {error}
          </div>
        </div>
      )}

      {!data && !error && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "60vh" }}>
          <div className="ad-loader">
            <div className="ad-loader-ring" />
            <span>Chargement…</span>
          </div>
        </div>
      )}

      {data && (
        <div className="ad-wrap">
          <div className="ad-page-header">
            <div>
              <div className="ad-eyebrow"><div className="ad-eyebrow-dot" />Espace administrateur</div>
              <h1 className="ad-page-title">Tableau de bord · <span>{data.antennaName}</span></h1>
            </div>
            <div className="ad-date">
              {new Date().toLocaleDateString(appLocale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </div>
          </div>

          {/* 🔥 Bandeau "Actions requises" — emplacement exact demandé, juste
              après la date et avant la grille de stats. */}
          <ElectionHomeBanner />
          <PendingActionsAlertBar items={pendingActionItems} />

          {/* Toutes les statistiques regroupées dans une grille unique de 3 par ligne */}
          <div className="ad-stats-grid">
            {stats.map((s, i) => {
              const isCurrency = FIXED_CURRENCIES.some((c) => c.label === s.label);
              return (
                <div 
                  key={s.label} 
                  className={`ad-stat-card${s.urgent ? " urgent" : ""}${s.clickable ? " ad-stat-clickable" : ""}${isCurrency ? " ad-stat-currency" : ""}`} 
                  style={{ animationDelay: `${0.08 + i * 0.06}s` }} 
                  onClick={s.onClick}
                  role={s.clickable ? "button" : undefined}
                  tabIndex={s.clickable ? 0 : undefined}
                >
                  <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 3, background: `linear-gradient(90deg,${s.color},${s.color}55)`, borderRadius: "18px 18px 0 0" }} />
                  <div className="ad-stat-top">
                    <div className="ad-stat-icon" style={{ background: s.bg, color: s.color }}>{s.icon}</div>
                    <span className="ad-stat-label">{s.label}</span>
                  </div>
                  <div className="ad-stat-value" style={{ color: s.urgent || isCurrency ? s.color : "var(--fg-111827, #111827)" }}>{s.value}</div>
                  <div className={`ad-stat-sub${s.trendUp === true ? " up" : ""}`}>{s.sub}</div>
                </div>
              );
            })}
          </div>

          {/* ── AJOUTÉ : carrousel projets + actualités (photos) ── */}
          <div className="ad-carousel-wrap">
            <DashboardCarousel
              projects={projectsInProgress}
              news={latestContents}
              accent="antenna"
              onOpenProject={id => setSelectedProject(projectsInProgress.find(p => p.id === id) ?? null)}
            />
          </div>

          {/* ── AJOUTÉ : "Projets en cours" + "Informations récentes" en
              défilement horizontal, même comportement que membre/super-admin. ── */}
          <div className="ad-bottom" style={{ marginBottom: '1rem' }}>
            <div className="ad-panel" style={{ animationDelay: "0.36s" }}>
              <div className="ad-panel-header">
                <div className="ad-panel-title">
                  <div className="ad-panel-icon" style={{ background: 'var(--bg-f5f3ff, #F5F3FF)', color: 'var(--fg-7c3aed, #7C3AED)' }}>
                    <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 012-2h2a2 2 0 012 2"/></svg>
                  </div>
                  Projets en cours
                </div>
                {projectsInProgress.length > 0 && (
                  <span className="ad-panel-badge" style={{ background: 'var(--bg-f5f3ff, #F5F3FF)', color: 'var(--fg-6d28d9, #6D28D9)', border: '1px solid var(--bd-ddd6fe, #DDD6FE)' }}>{projectsInProgress.length}</span>
                )}
              </div>
              <div className="ad-cards-viewport">
                {projectsInProgress.length === 0 ? (
                  <div className="ad-empty">
                    <div className="ad-empty-icon">📁</div>
                    <p>Aucun projet actif</p>
                  </div>
                ) : (
                  <div className="ad-cards-track">
                    {projectsInProgress.map(p => (
                      <div key={p.id} className="ad-true-card ad-tc-proj" onClick={() => setSelectedProject(p)}>
                        <StatusBadge status={p.status || 'DRAFT'} />
                        <div className="ad-tc-title">{p.title}</div>
                        <div className="ad-tc-meta">
                          <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                          Mis à jour le {formatDate(p.updatedAt || p.createdAt || null)}
                        </div>
                        <div className="ad-tc-btn" style={{ color: 'var(--fg-2563eb, #2563EB)' }}>Voir le projet ➔</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="ad-panel" style={{ animationDelay: "0.4s" }}>
              <div className="ad-panel-header">
                <div className="ad-panel-title">
                  <div className="ad-panel-icon" style={{ background: 'var(--bg-ecfdf5, #ECFDF5)', color: 'var(--fg-059669, #059669)' }}>
                    <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z"/></svg>
                  </div>
                  Informations récentes
                </div>
              </div>
              <div className="ad-cards-viewport">
                {latestContents.length === 0 ? (
                  <div className="ad-empty">
                    <div className="ad-empty-icon">📄</div>
                    <p>Aucune actualité publiée</p>
                  </div>
                ) : (
                  <div className="ad-cards-track">
                    {latestContents.map(c => (
                      <div key={c.id} className="ad-true-card ad-tc-news" onClick={() => setSelectedContent(c)}>
                        <StatusBadge status={c.status} />
                        <div className="ad-tc-title">{c.title}</div>
                        <div className="ad-tc-meta">
                          <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                          Publié le {formatDate(c.createdAt)}
                        </div>
                        <div className="ad-tc-btn" style={{ color: 'var(--fg-059669, #059669)' }}>Lire l&apos;article ➔</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ── AJOUTÉ : "Cotisations récentes" — plein-largeur, sous les
              carrousels et au-dessus des demandes d'adhésion / alertes. ── */}
          <div className="ad-bottom" style={{ marginBottom: '1rem' }}>
            <div className="ad-panel ad-panel-full" style={{ animationDelay: "0.44s" }}>
              <div className="ad-panel-header">
                <div className="ad-panel-title">
                  <div className="ad-panel-icon" style={{ background: 'var(--bg-ecfdf5, #ECFDF5)', color: 'var(--fg-059669, #059669)' }}>
                    <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                  </div>
                  Cotisations récentes
                </div>
                {recentContributions.length > 0 && (
                  <span className="ad-panel-badge" style={{ background: 'var(--bg-ecfdf5, #ECFDF5)', color: 'var(--fg-065f46, #065F46)', border: '1px solid var(--bd-a7f3d0, #A7F3D0)' }}>{recentContributions.length}</span>
                )}
              </div>
              <div className="ad-panel-body">
                <table className="ad-table">
                  <thead>
                    <tr>
                      <th>Membre</th>
                      <th className="hide-mobile">Motif</th>
                      <th>Montant</th>
                      <th>Statut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentContributions.length === 0 ? (
                      <EmptyRow cols={4} label="Aucune cotisation récente" />
                    ) : (
                      recentContributions.map((c) => {
                        const pc = getPurposeConfig(c.purpose);
                        const memberName = c.member ? `${c.member.firstName} ${c.member.lastName}` : 'Inconnu';
                        return (
                          <tr key={c.id}>
                            <td>
                              <div className="ad-user-cell">
                                <div className="ad-avatar">{getInitials(c.member?.firstName ?? '?', c.member?.lastName ?? '?')}</div>
                                <div className="ad-member-name">{memberName}</div>
                              </div>
                            </td>
                            <td className="hide-mobile">
                              {pc ? (
                                <span className="ad-motif-badge" style={{ background: pc.bg, color: pc.color }}>
                                  {pc.icon} {pc.label}
                                </span>
                              ) : (
                                <span className="ad-motif-badge" style={{ background: 'var(--bg-ecfdf5, #ECFDF5)', color: 'var(--fg-059669, #059669)' }}>📅 Cotisation</span>
                              )}
                            </td>
                            <td className="mono">{formatCurrency(c.amount, c.currency || defaultCurrency)}</td>
                            <td><StatusBadge status={c.status} /></td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* ── "Demandes d'adhésion" + "Alertes & Rappels" — reste en bas de page ── */}
          <div className="ad-bottom">
            <div className="ad-panel">
              <div className="ad-panel-header">
                <div className="ad-panel-title">
                  <div className="ad-panel-icon">
                    <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"/>
                    </svg>
                  </div>
                  Demandes d&apos;adhésion
                </div>
                {data.recentPendingAccounts.length > 0 && (
                  <span className="ad-panel-badge">{data.recentPendingAccounts.length} en attente</span>
                )}
              </div>
              <div className="ad-panel-body">
                <table className="ad-table">
                  <thead>
                    <tr>
                      <th>Membre</th>
                      <th className="hide-mobile">Email</th>
                      <th>Statut</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentPendingAccounts.length === 0 ? (
                      <EmptyRow cols={4} label="Aucune demande d'adhésion en attente" />
                    ) : (
                      data.recentPendingAccounts.map((acc) => (
                        <tr key={acc.id} className="ad-row-clickable" onClick={() => setSelectedAccount(acc)}>
                          <td>
                            <div className="ad-user-cell">
                              <div className="ad-avatar">{getInitials(acc.firstName, acc.lastName)}</div>
                              <div>
                                <div className="ad-member-name">{acc.firstName} {acc.lastName}</div>
                                <div className="ad-member-email hide-desktop">{acc.email}</div>
                              </div>
                            </div>
                          </td>
                          <td className="hide-mobile" style={{ fontSize: '0.8rem', color: 'var(--fg-6b7280, #6B7280)' }}>
                            {acc.email}
                          </td>
                          <td>
                            <StatusBadge status="PENDING" />
                          </td>
                          <td className="muted">
                            {timeAgo(acc.createdAt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="ad-panel" style={{ animationDelay: "0.35s" }}>
              <div className="ad-panel-header">
                <div className="ad-panel-title">
                  <div className="ad-panel-icon" style={{ background: "var(--bg-fef3c7, #FEF3C7)", color: "var(--fg-d97706, #D97706)" }}>
                    <svg width="15" height="15" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/>
                    </svg>
                  </div>
                  Alertes &amp; Rappels
                </div>
              </div>
              <div>
                {/* Alerte Retardataires : REDIRECTION */}
                <div className="ad-alert-item">
                  <div className="ad-alert-dot" style={{ background: "var(--bg-f59e0b, #F59E0B)" }} />
                  <div>
                    <div className="ad-alert-title">Membres en retard de cotisation</div>
                    <div className="ad-alert-desc">Certains membres accusent un retard de cotisation — à relancer dès maintenant.</div>
                    <button 
                      className="ad-alert-action" 
                      onClick={() => router.push('/admin/late-members')}
                    >
                      Voir la liste <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3"/></svg>
                    </button>
                  </div>
                </div>

                {/* Alerte Cotisations : REDIRECTION */}
                {data.stats.pendingContributions > 0 && (
                  <div className="ad-alert-item">
                    <div className="ad-alert-dot" style={{ background: "#7C3AED" }} />
                    <div>
                      <div className="ad-alert-title">{data.stats.pendingContributions} cotisation{data.stats.pendingContributions > 1 ? "s" : ""} à valider</div>
                      <div className="ad-alert-desc">Des paiements soumis par les membres attendent votre validation.</div>
                      <button 
                        className="ad-alert-action" 
                        style={{ color: "var(--fg-7c3aed, #7C3AED)" }}
                        onClick={() => router.push('/admin/contributions')}
                      >
                        Valider maintenant <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3"/></svg>
                      </button>
                    </div>
                  </div>
                )}

                {/* Alerte Projets : REDIRECTION */}
                <div className="ad-alert-item">
                  <div className="ad-alert-dot" style={{ background: "#059669" }} />
                  <div>
                    <div className="ad-alert-title">Projets actifs</div>
                    <div className="ad-alert-desc">{data.stats.activeProjects} projet{data.stats.activeProjects !== 1 ? "s" : ""} en cours nécessite{data.stats.activeProjects === 1 ? "" : "nt"} un suivi.</div>
                    <button 
                      className="ad-alert-action" 
                      style={{ color: "var(--fg-059669, #059669)" }}
                      onClick={() => router.push('/admin/projects')}
                    >
                      Suivre les projets <svg width="12" height="12" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3"/></svg>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedCurrency && (
        <BalancesModal
          currency={selectedCurrency}
          balances={currencyGroups[selectedCurrency]?.antennas}
          onClose={() => setSelectedCurrency(null)}
        />
      )}

      {selectedAccount && (
        <AccountDetailModal
          user={selectedAccount}
          onClose={() => setSelectedAccount(null)}
        />
      )}

      {showLateMembersModal && (
        <LateMembersModal
          members={lateMembers}
          pricing={pricing}
          onClose={() => setShowLateMembersModal(false)}
        />
      )}

      {selectedProject && (
        <ProjectDetailModal
          project={selectedProject}
          onClose={() => setSelectedProject(null)}
        />
      )}

      {selectedContent && (
        <ContentDetailModal
          content={selectedContent}
          onClose={() => setSelectedContent(null)}
        />
      )}
    </AppShell>
  );
}