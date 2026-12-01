// backend/src/modules/admin/admin.service.ts
//
// v+ — 🆕 ANNUAIRE EN CARTES : listMembers() renvoie en plus la photo et l'antenne de chaque membre, ainsi que le
//   nombre de comptes par statut (`statusCounts`, même périmètre et même recherche). Tri stable pour la pagination.
//
// v+ — 🔥 CORRIGÉ : le « Village d'origine » saisi dans les formulaires n'était jamais enregistré (aucune colonne en
//   base, champ ignoré ici). Il est désormais lu et écrit (`users.originVillage`).
//
// v1.5 — 🔥 CORRIGÉ (audit des projets) : (1) listProjects() construisait `andConditions` (visibilité par antenne +
//   recherche `q`) sans jamais les appliquer : un admin d'antenne voyait les brouillons / projets « à valider » de
//   TOUTES les antennes et la recherche était ignorée ; (2) création / modification : statut validé (400),
//   transition contrôlée (409), montants et dates via moneyPatch/datePatch (0 enfin accepté, montant invalide =
//   400), devise = celle de l'antenne (au lieu de « EUR » par défaut), titre obligatoire, `archivedAt`, fonds
//   collectés ; (3) un admin d'antenne ne valide plus lui-même un projet « à valider » ; (4) deleteProject()
//   refuse (409) un projet qui porte fiches de suivi / votes / écritures / dépenses / actualités ; (5) approbation
//   et rejet d'une proposition : statut vérifié et réservé atomiquement (409 si déjà traitée), projet créé dans la
//   même transaction et rattaché à sa proposition (`sourceProposalId`).
//
// v1.1 — 🔥 CORRECTION : bug des retardataires (même famille que
//   dashboard-member.service.ts). listLateMembers() calculait diffMonths à
//   partir de la date de validation du DERNIER versement uniquement
//   (orderBy validatedAt desc, take 1) puis un diff de dates brut — un
//   membre ayant validé ses 12 mois d'un coup en janvier (donc
//   validatedAt = janvier pour les 12) ressortait "en retard" dès février,
//   sans jamais regarder monthReference/yearReference. Repris ici le même
//   couple buildCoveredMonths/computeLateMonths que member.service.ts et
//   dashboard-member.service.ts (pattern déjà dupliqué à plusieurs endroits
//   du code, ex. getPricingMap()).
//
// v1.2 — 🔥 AJOUT : listLateMembers() renvoie désormais `currency` et
//   `antennaName` par membre, requis par LateMembersModal (admin/page.tsx et
//   super-admin/page.tsx) pour estimer le montant dû (mois × tarif) — absent
//   jusqu'ici, ce qui faisait retomber ces pages sur un repli 'GNF'
//   silencieusement faux pour toute autre devise. Seuil également abaissé à
//   1 mois (au lieu de 3) : cette liste alimente /admin/late-members,
//   consultée par ANTENNA_ADMIN et SUPER_ADMIN pour relancer tôt,
//   contrairement à la vue "communautaire" (member.service.ts::listLateMembers)
//   qui reste à 3.
//
// v1.3 — 🔥 AJOUT : getMemberCard() — permet à un admin d'antenne de
//   consulter la carte de membre d'un membre de sa/ses propre(s) antenne(s)
//   (icône "œil" sur la modale de détails, admin/members/page.tsx). Scope
//   identique au reste du fichier : getAdminContext() + antennaIds.
//
// v1.4 — 🔥 CORRIGÉ (updateProject) : deleteMany des pièces jointes ne
//   s'exécutait que si `data.photoIds.length > 0`. Quand on supprimait la
//   dernière photo restante d'un projet, photoIds arrivait vide ([]) —
//   `Array.isArray` était vrai mais `length > 0` faux, donc tout le bloc
//   (deleteMany ET createMany) était sauté : l'ancienne pièce jointe restait
//   en base et réapparaissait au chargement suivant, alors que l'écran
//   l'affichait comme supprimée (état local optimiste côté front). Le
//   deleteMany s'exécute désormais dès que photoIds est fourni (tableau,
//   même vide) ; seul le createMany reste conditionné à un tableau non vide.
//
// v1.5 — 🔥 CORRIGÉ (cotisations : validate / reject / update) — intégrité du
//   ledger.
//   • validateContribution : aucun contrôle de statut. Une 2e validation (double
//     clic, 2 admins) tentait de recréer une LedgerEntry avec le même
//     contributionId (@unique) → erreur 500 en pleine transaction ; valider une
//     cotisation CANCELLED était aussi possible. La transition est maintenant
//     « réservée » de façon atomique (updateMany conditionné au statut) dans la
//     même $transaction que la création du ledger. Les cotisations déjà
//     VALIDATED ou CANCELLED renvoient un 409 clair. REJECTED reste
//     re-validable (correction d'une erreur de l'admin). Les champs de rejet
//     sont remis à zéro lors de la validation.
//   • rejectContribution : écrivait validatedAt/validatedByUserId au lieu de
//     rejectedAt/rejectedByUserId (ce que fait déjà contributions.service.ts),
//     et rejeter une cotisation VALIDATED laissait son écriture de ledger en
//     place (solde gonflé, cotisation REJECTED). Le rejet d'une VALIDATED
//     supprime désormais son écriture de ledger dans la même transaction (même
//     logique que deleteContribution). Motif obligatoire (plus de « Motif :
//     undefined » dans la notification).
//   • updateContribution : montant non validé (NaN, ≤ 0, chaîne…) → 500 Prisma
//     ou montant négatif écrit dans le ledger. Contrôle strict + arrondi à 2
//     décimales (Decimal(14,2)). Cotisation REJECTED/CANCELLED non modifiable.
//
// v1.6 — 🔥 CORRIGÉ (droits d'affectation) : les 4 droits d'AntennaAdminAssignment
//   (canValidateMembers, canValidateContributions, canManageProjects,
//   canManageContent — tous à true par défaut) n'étaient lus nulle part sauf
//   dans contributions.service.ts : les décocher n'avait aucun effet sur les
//   routes /admin/*, qui sont celles qu'utilise réellement le back-office.
//   Nouveau garde assertAssignmentFlag() appliqué aux approbations de comptes,
//   à validate/reject/update/delete des cotisations, aux propositions de
//   projets, aux projets et aux contenus. Ne concerne que les ANTENNA_ADMIN
//   (le SUPER_ADMIN n'a pas de filtre d'antenne) ; comme les droits valent true
//   par défaut, aucun admin existant ne perd d'accès tant que personne ne les
//   a explicitement retirés.
//
// v1.7 — 🔥 CORRIGÉ (deleteContribution) : supprimer une cotisation VALIDATED
//   l'effaçait définitivement de la base (plus aucune trace de qui avait validé
//   ni annulé, historique du membre faussé). Elle passe désormais en CANCELLED
//   (cancelledAt / cancelledByUserId) et son écriture de ledger est retirée dans
//   la même transaction ; le membre est notifié. Les cotisations jamais validées
//   restent supprimables comme avant. Le front (DELETE /admin/contributions/:id,
//   statut « Annulée » déjà géré) n'a pas à changer.
//
import { Injectable, NotFoundException, ForbiddenException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { UserStatus, ContributionStatus, ContributionPurpose, ProjectStatus, PostStatus, Prisma, UserRole, ProposalStatus, NotificationType, LedgerEntryType } from '@prisma/client';
import { memberMapper } from '../member/member.mapper';
import { assertProjectDeletable, assertProjectTransition, archivedAtFor, datePatch, moneyPatch, normalizeProjectStatus, resolveProjectCurrency } from '../project-finance/projects-policy';
import { NotificationsService } from '../notifications/notifications.service';
import * as bcrypt from 'bcryptjs';
import { CreateMemberDto } from './dto/create-member.dto';

// ─── Helpers retard (identiques à member.service.ts / dashboard-member.service.ts) ──
function buildCoveredMonths(
  contributions: Array<{
    monthReference: number | null;
    yearReference: number | null;
    validatedAt: Date | null;
    createdAt: Date;
    amount?: unknown;
  }>,
  monthlyPrice: number,
): Set<string> {
  const covered = new Set<string>();

  for (const c of contributions) {
    const amt = c.amount != null ? Number(c.amount) : 0;

    const numMonths =
      monthlyPrice > 0 && amt > 0
        ? Math.min(48, Math.max(1, Math.floor(amt / monthlyPrice)))
        : 1;

    let m: number;
    let y: number;

    if (c.monthReference && c.yearReference) {
      m = c.monthReference;
      y = c.yearReference;
    } else {
      const d = new Date(c.validatedAt ?? c.createdAt);
      m = d.getMonth() + 1;
      y = d.getFullYear();
    }

    for (let i = 0; i < numMonths; i++) {
      covered.add(`${y}-${String(m).padStart(2, '0')}`);
      m++;
      if (m > 12) { m = 1; y++; }
    }
  }

  return covered;
}

function computeLateMonths(
  coveredMonths: Set<string>,
  joinDate: Date,
  maxLookback = 24,
): number {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  let lateMonths = 0;
  let checkMonth = currentMonth - 1;
  let checkYear = currentYear;

  if (checkMonth < 1) {
    checkMonth = 12;
    checkYear--;
  }

  for (let i = 0; i < maxLookback; i++) {
    const key = `${checkYear}-${String(checkMonth).padStart(2, '0')}`;
    const monthStart = new Date(checkYear, checkMonth - 1, 1);

    if (monthStart < new Date(joinDate.getFullYear(), joinDate.getMonth(), 1))
      break;

    if (!coveredMonths.has(key)) lateMonths++;

    checkMonth--;
    if (checkMonth < 1) { checkMonth = 12; checkYear--; }
  }

  return lateMonths;
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // ─── getPricingMap (même pattern dupliqué que member.service.ts /
  //   contributions.service.ts / dashboard-member.service.ts) ──────────────
  private async getPricingMap(
    associationId: string,
  ): Promise<Record<string, { monthlyQuota: number; membershipCard: number }>> {
    const rows = await this.prisma.pricing.findMany({ where: { associationId } });
    const map: Record<string, { monthlyQuota: number; membershipCard: number }> = {};
    for (const p of rows) {
      map[p.currency] = {
        monthlyQuota: Number(p.monthlyQuota),
        membershipCard: Number(p.membershipCard),
      };
    }
    return map;
  }

  /**
   * Helper privé pour récupérer le contexte complet (Antenne(s) + Association)
   * CORRECTION CHIRURGICALE : Support du SUPER_ADMIN sans assignation d'antenne fixe.
   * CORRECTION (2) : un admin peut être responsable de PLUSIEURS antennes (tant
   * qu'elles partagent la même devise) — on renvoie donc désormais la liste
   * complète de ses antennes actives (`antennaIds`) via `findMany`, au lieu
   * d'une seule antenne choisie arbitrairement par `findFirst`. C'était la
   * cause du bug où un admin multi-antennes ne voyait les cotisations/membres/
   * projets/documents/annonces que d'UNE seule de ses antennes.
   */
  private async getAdminContext(adminId: string) {
    const user = await this.prisma.user.findUnique({ 
      where: { id: adminId },
      select: { id: true, role: true, associationId: true }
    });

    if (!user) throw new ForbiddenException("Utilisateur introuvable.");

    if (user.role === UserRole.SUPER_ADMIN) {
      return {
        antennaIds: undefined,
        associationId: user.associationId
      };
    }

    const assignments = await this.prisma.antennaAdminAssignment.findMany({
      where: { adminUserId: adminId, isActive: true },
      include: { antenna: true }
    });

    if (assignments.length === 0 || !assignments[0].antenna) {
      throw new ForbiddenException("Vous n'avez aucune antenne active assignée.");
    }

    return {
      antennaIds: assignments.map(a => a.antennaId),
      associationId: assignments[0].antenna.associationId
    };
  }

  /**
   * Garde de droits d'affectation (voir v1.6). `antennaIds === undefined` =
   * SUPER_ADMIN → toujours autorisé. Sinon, l'admin doit avoir une affectation
   * ACTIVE avec le droit demandé : sur l'antenne ciblée si elle est connue, sur
   * au moins l'une de ses antennes sinon.
   */
  private async assertAssignmentFlag(
    adminId: string,
    antennaIds: string[] | undefined,
    flag: 'canValidateMembers' | 'canValidateContributions' | 'canManageProjects' | 'canManageContent',
    antennaId?: string | null,
  ): Promise<void> {
    if (!antennaIds) return;

    const allowed = await this.prisma.antennaAdminAssignment.findFirst({
      where: {
        adminUserId: adminId,
        isActive: true,
        [flag]: true,
        ...(antennaId ? { antennaId } : { antennaId: { in: antennaIds } }),
      },
      select: { id: true },
    });

    if (!allowed) {
      throw new ForbiddenException("Vous n'avez pas le droit d'effectuer cette action pour cette antenne.");
    }
  }

  /**
   * Vérifie s'il reste au moins une contribution MEMBERSHIP_CARD validée
   * pour ce membre. Si oui → carte déverrouillée. Sinon → reverrouillée.
   */
  private async _syncVirtualCardLock(memberUserId: string, associationId: string): Promise<void> {
    const activeCardContribution = await this.prisma.contribution.findFirst({
      where: {
        memberUserId,
        associationId,
        purpose: 'MEMBERSHIP_CARD',
        status: ContributionStatus.VALIDATED,
      },
    });

    const shouldLock = !activeCardContribution;

    await this.prisma.virtualCard.updateMany({
      where: { userId: memberUserId },
      data: { isLocked: shouldLock },
    });

    if (shouldLock) {
      await this.notifications.createForUser({
        associationId,
        userId: memberUserId,
        message: `Votre carte membre a été désactivée suite à l'annulation de votre cotisation.`,
        type: NotificationType.SYSTEM_ALERT,
        title: 'Carte membre désactivée',
      });
    }
  }

  /**
   * Détermine l'antenne cible d'un nouveau MEMBRE pour un admin qui peut gérer
   * plusieurs antennes. Un membre doit toujours appartenir à une antenne réelle
   * (jamais "global"). Si le front envoie un antennaId explicite (sélecteur),
   * on vérifie qu'il fait bien partie des antennes actives de l'admin. Sinon,
   * on retombe sur le comportement historique (première antenne gérée, ou
   * première antenne de l'association pour un SUPER_ADMIN) — ce fallback est
   * volontairement conservé pour ne rien casser tant que le sélecteur n'est
   * pas branché sur le formulaire de création.
   */
  private async resolveRequiredAntennaId(
    antennaIds: string[] | undefined,
    associationId: string,
    requestedAntennaId?: string,
  ): Promise<string> {
    if (requestedAntennaId) {
      if (antennaIds && !antennaIds.includes(requestedAntennaId)) {
        throw new ForbiddenException("Cette antenne ne fait pas partie de vos antennes assignées.");
      }
      return requestedAntennaId;
    }

    if (antennaIds?.length) {
      return antennaIds[0];
    }

    const fallback = await this.prisma.antenna.findFirst({ where: { associationId } });
    if (!fallback) throw new NotFoundException("Aucune antenne disponible pour cette association.");
    return fallback.id;
  }

  /**
   * Même logique que `resolveRequiredAntennaId`, mais pour les entités qui
   * peuvent rester "globales" (antennaId null) — projets, documents, annonces.
   */
  private async resolveOptionalAntennaId(
    antennaIds: string[] | undefined,
    requestedAntennaId?: string,
  ): Promise<string | null> {
    if (requestedAntennaId) {
      if (antennaIds && !antennaIds.includes(requestedAntennaId)) {
        throw new ForbiddenException("Cette antenne ne fait pas partie de vos antennes assignées.");
      }
      return requestedAntennaId;
    }
    return antennaIds?.[0] || null;
  }

  // --- GESTION DES MEMBRES (APPROBATIONS) ---

  async listPendingApprovals(adminId: string, page: number, pageSize: number) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const skip = (page - 1) * pageSize;
    const where: Prisma.UserWhereInput = { 
      associationId,
      status: UserStatus.PENDING_APPROVAL, 
      role: UserRole.MEMBER, 
      ...(antennaIds ? { memberships: { some: { antennaId: { in: antennaIds } } } } : {}) 
    };

    const [items, total] = await Promise.all([
      this.prisma.user.findMany({ 
        where, 
        skip, 
        take: pageSize, 
        orderBy: { createdAt: 'desc' }, 
        include: { memberships: { include: { antenna: true } } } 
      }),
      this.prisma.user.count({ where }),
    ]);

    return { 
      items: items.map(u => memberMapper.userSummary(u)), 
      total, 
      page, 
      pageSize, 
      totalPages: Math.ceil(total / pageSize) 
    };
  }

  async approveMember(userId: string, adminId: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const user = await this.prisma.user.findFirst({ 
      where: { 
        id: userId, 
        associationId, 
        ...(antennaIds ? { memberships: { some: { antennaId: { in: antennaIds } } } } : {}) 
      } 
    });
    if (!user) throw new NotFoundException("Membre introuvable.");
    await this.assertAssignmentFlag(adminId, antennaIds, 'canValidateMembers');

    const updated = await this.prisma.user.update({ 
      where: { id: userId }, 
      data: { status: UserStatus.ACTIVE, approvedByUserId: adminId, approvedAt: new Date() } 
    });

    await this.notifications.createForUser({
      associationId,
      userId: updated.id,
      message: `Félicitations ! Votre compte a été approuvé par l'administration.`,
      type: NotificationType.ACCOUNT_APPROVED,
      title: 'Compte activé',
    });

    return updated;
  }

  async rejectMember(userId: string, adminId: string, reason: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const user = await this.prisma.user.findFirst({ 
      where: { 
        id: userId, 
        associationId, 
        ...(antennaIds ? { memberships: { some: { antennaId: { in: antennaIds } } } } : {}) 
      } 
    });
    if (!user) throw new NotFoundException("Membre introuvable.");
    await this.assertAssignmentFlag(adminId, antennaIds, 'canValidateMembers');

    const updated = await this.prisma.user.update({ 
      where: { id: userId }, 
      data: { status: UserStatus.REJECTED, rejectedByUserId: adminId, rejectedAt: new Date(), rejectionReason: reason } 
    });

    await this.notifications.createForUser({
      associationId,
      userId: updated.id,
      message: `Votre demande d'adhésion a été rejetée. Motif : ${reason}`,
      type: NotificationType.ACCOUNT_REJECTED,
      title: 'Demande refusée',
    });

    return updated;
  }

  async listMembers(adminId: string, page: number, pageSize: number, q?: string, status?: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const skip = (page - 1) * pageSize;
    // Périmètre + recherche, sans filtre de statut : sert aussi aux compteurs par statut.
    const scope: Prisma.UserWhereInput = {
      associationId,
      role: UserRole.MEMBER,
      ...(antennaIds ? { memberships: { some: { antennaId: { in: antennaIds } } } } : {}),
      ...(q
        ? {
            OR: [
              { firstName: { contains: q, mode: 'insensitive' } },
              { lastName: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const where: Prisma.UserWhereInput = {
      ...scope,
      ...(status ? { status: status as UserStatus } : { NOT: { status: UserStatus.DELETED } }),
    };

    const [items, total, grouped] = await Promise.all([
      this.prisma.user.findMany({ 
        where, 
        skip, 
        take: pageSize, 
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }],
        include: {
          virtualCard: true,
          profilePhoto: { select: { url: true } },
          memberships: {
            where: { leftAt: null, ...(antennaIds ? { antennaId: { in: antennaIds } } : {}) },
            select: { antenna: { select: { name: true } } },
            take: 1,
          },
        },
      }),
      this.prisma.user.count({ where }),
      this.prisma.user.groupBy({
        by: ['status'],
        where: { ...scope, NOT: { status: UserStatus.DELETED } },
        _count: { _all: true },
      }),
    ]);

    return {
      items: items.map(u => ({ ...memberMapper.userSummary(u), antennaName: u.memberships[0]?.antenna?.name ?? null })),
      total,
      page,
      pageSize,
      statusCounts: Object.fromEntries(grouped.map(g => [g.status, g._count._all])),
    };
  }

  // 🔥 NOUVEAU (v1.3) : consultation de la carte de membre par un admin
  // d'antenne (ou super admin), pour l'icône "œil" côté frontend. Même
  // scope que listMembers()/updateAntennaMember() : le membre doit
  // appartenir à l'association ET (si ANTENNA_ADMIN) à une antenne gérée
  // par l'admin — sinon 404, jamais de fuite d'info cross-antenne.
  async getMemberCard(memberId: string, adminId: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);

    const user = await this.prisma.user.findFirst({
      where: {
        id: memberId,
        associationId,
        role: UserRole.MEMBER,
        ...(antennaIds ? { memberships: { some: { antennaId: { in: antennaIds } } } } : {}),
      },
    });
    if (!user) throw new NotFoundException("Membre introuvable ou hors de votre périmètre.");

    const virtualCard = await this.prisma.virtualCard.findUnique({
      where: { userId: memberId },
      include: {
        user: {
          include: {
            memberships: { include: { antenna: true } },
            profilePhoto: true,
          },
        },
      },
    });

    if (!virtualCard || virtualCard.user.associationId !== associationId) {
      throw new NotFoundException("Ce membre n'a pas encore de carte membre.");
    }

    return {
      cardNumber: virtualCard.cardNumber,
      isLocked: virtualCard.isLocked,
      expiresAt: virtualCard.expiresAt ? virtualCard.expiresAt.toISOString() : null,
      qrToken: virtualCard.qrToken,
      antennaName: virtualCard.user.memberships[0]?.antenna?.name || 'Inconnue',
      user: {
        firstName: virtualCard.user.firstName,
        lastName: virtualCard.user.lastName,
        birthDate: virtualCard.user.birthDate ? virtualCard.user.birthDate.toISOString() : null,
        placeOfBirth: virtualCard.user.placeOfBirth,
        originVillage: virtualCard.user.originSubPrefecture,
        country: virtualCard.user.country,
        city: virtualCard.user.city,
        profilePhotoUrl: virtualCard.user.profilePhoto?.url || null,
        function: virtualCard.user.function,
        professionalStatus: virtualCard.user.professionalStatus,
      },
    };
  }

  async exportMembers(adminId: string): Promise<string> {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const members = await this.prisma.user.findMany({ 
      where: { 
        associationId,
        role: UserRole.MEMBER,
        ...(antennaIds ? { memberships: { some: { antennaId: { in: antennaIds } } } } : {})
      }, 
      orderBy: { lastName: 'asc' } 
    });

    const header = "Nom;Prenom;Email;Statut;Date d'inscription\n";
    const rows = members.map(m => `${m.lastName};${m.firstName};${m.email};${m.status};${m.createdAt.toISOString()}`).join('\n');
    return header + rows;
  }

  // 🔥 CORRIGÉ (v1.1) : basé sur les mois réellement couverts
  // (buildCoveredMonths/computeLateMonths, alignés sur member.service.ts et
  // dashboard-member.service.ts) au lieu d'un simple diff sur la date de
  // validation du dernier versement — cf. commentaire en tête de fichier.
  // 🔥 v1.2 : ajout de `currency` / `antennaName` dans le retour, et seuil
  // abaissé à 1 mois (cf. commentaire en tête de fichier).
  async listLateMembers(adminId: string, page: number, pageSize: number) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);

    const [users, allPricing] = await Promise.all([
      this.prisma.user.findMany({ 
        where: { 
          associationId,
          status: UserStatus.ACTIVE, 
          role: UserRole.MEMBER,
          ...(antennaIds ? { memberships: { some: { antennaId: { in: antennaIds } } } } : {}) 
        },
        orderBy: { lastName: 'asc' },
        include: {
          contributions: {
            where: {
              status: ContributionStatus.VALIDATED,
              purpose: { in: [ContributionPurpose.REGULAR_QUOTA, ContributionPurpose.LATE_QUOTA] },
            },
            select: {
              monthReference: true,
              yearReference: true,
              validatedAt: true,
              createdAt: true,
              amount: true,
            },
          },
          memberships: {
            where: { isPrimary: true },
            take: 1,
            select: { antenna: { select: { defaultCurrency: true, name: true } } },
          },
        },
      }),
      this.getPricingMap(associationId),
    ]);

    const lastAnyValidated = await this.prisma.contribution.findMany({
      where: {
        associationId,
        status: ContributionStatus.VALIDATED,
        memberUserId: { in: users.map(u => u.id) },
      },
      orderBy: { validatedAt: 'desc' },
      distinct: ['memberUserId'],
      select: { memberUserId: true, validatedAt: true },
    });
    const lastValidatedByUser = new Map(lastAnyValidated.map(c => [c.memberUserId, c.validatedAt]));

    const lateMembers = users
      .map((u) => {
        const antCurrency = u.memberships[0]?.antenna?.defaultCurrency ?? 'EUR';
        const monthlyPrice =
          Number(allPricing[antCurrency]?.monthlyQuota) ||
          Number(allPricing['EUR']?.monthlyQuota)        ||
          0;
        const covered = buildCoveredMonths(u.contributions, monthlyPrice);
        const referenceDate = u.approvedAt || u.createdAt;
        const lateMonths = computeLateMonths(covered, referenceDate);

        return {
          ...memberMapper.userSummary(u),
          lateMonths,
          lastValidatedContributionAt: lastValidatedByUser.get(u.id) ?? null,
          currency: antCurrency,
          antennaName: u.memberships[0]?.antenna?.name ?? null,
        };
      })
      .filter((m) => m.lateMonths >= 1)
      .sort((a, b) => b.lateMonths - a.lateMonths);

    const skip = (page - 1) * pageSize;
    const paginatedItems = lateMembers.slice(skip, skip + pageSize);

    return { 
      items: paginatedItems, 
      total: lateMembers.length, 
      page, 
      pageSize,
      totalPages: Math.ceil(lateMembers.length / pageSize)
    };
  }

  async createMember(adminId: string, data: CreateMemberDto & { antennaId?: string }) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);

    const existing = await this.prisma.user.findUnique({ where: { email: data.email } });
    if (existing) {
      throw new ConflictException("Cet email est déjà utilisé.");
    }

    const passwordHash = await bcrypt.hash(data.password, 10);

    const targetAntennaId = await this.resolveRequiredAntennaId(antennaIds, associationId, data.antennaId);

    const newUser = await this.prisma.user.create({
      data: {
        email: data.email,
        passwordHash,
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
        city: data.city,
        country: data.country,
        postalCode: data.postalCode,
        addressLine1: data.addressLine1,
        addressLine2: data.addressLine2,
        originSubPrefecture: data.originSubPrefecture,
        originVillage: data.originVillage?.trim() || null,
        professionalStatus: data.professionalStatus,
        function: data.function,
        birthDate: data.birthDate ? new Date(data.birthDate) : null,
        placeOfBirth: data.placeOfBirth,
        countryOfBirth: data.birthCountry,
        role: UserRole.MEMBER,
        status: UserStatus.ACTIVE,
        associationId,
        createdByUserId: adminId,
        approvedByUserId: adminId,
        approvedAt: new Date(),
        emailVerifiedAt: new Date(),
        memberships: {
          create: {
            antennaId: targetAntennaId,
            associationId,
            status: 'APPROVED',
            isPrimary: true,
            joinedAt: new Date(),
            approvedByUserId: adminId,
            approvedAt: new Date(),
          }
        }
      }
    });

    return { 
      message: "Membre créé avec succès.",
      user: memberMapper.userSummary(newUser)
    };
  }

  async suspendUser(userId: string, adminId: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const user = await this.prisma.user.findFirst({ 
      where: { 
        id: userId, 
        associationId, 
        ...(antennaIds ? { memberships: { some: { antennaId: { in: antennaIds } } } } : {}) 
      } 
    });
    if (!user) throw new NotFoundException("Membre introuvable.");

    const updated = await this.prisma.user.update({ 
      where: { id: userId }, 
      data: { status: UserStatus.SUSPENDED, suspendedByUserId: adminId, suspendedAt: new Date() } 
    });

    await this.notifications.createForUser({
      associationId,
      userId: updated.id,
      message: `Votre compte membre a été suspendu par l'administration.`,
      type: NotificationType.ACCOUNT_SUSPENDED,
      title: 'Compte suspendu',
    });

    return updated;
  }

  async activateUser(userId: string, adminId: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const user = await this.prisma.user.findFirst({ 
      where: { 
        id: userId, 
        associationId, 
        ...(antennaIds ? { memberships: { some: { antennaId: { in: antennaIds } } } } : {}) 
      } 
    });
    if (!user) throw new NotFoundException("Membre introuvable.");

    const updated = await this.prisma.user.update({ 
      where: { id: userId }, 
      data: { status: UserStatus.ACTIVE, suspendedByUserId: null, suspendedAt: null } 
    });

    await this.notifications.createForUser({
      associationId,
      userId: updated.id,
      message: `Votre compte membre a été réactivé. Vous pouvez à nouveau accéder à tous les services.`,
      type: NotificationType.ACCOUNT_APPROVED,
    });

    return updated;
  }

  async deleteUser(userId: string, adminId: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const user = await this.prisma.user.findFirst({ 
      where: { 
        id: userId, 
        associationId, 
        ...(antennaIds ? { memberships: { some: { antennaId: { in: antennaIds } } } } : {}) 
      } 
    });
    if (!user) throw new NotFoundException("Membre introuvable.");

    return this.prisma.user.update({ 
      where: { id: userId }, 
      data: { status: UserStatus.DELETED, deletedByUserId: adminId, deletedAt: new Date() } 
    });
  }

  async updateAntennaMember(userId: string, adminId: string, data: any) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const user = await this.prisma.user.findFirst({ 
      where: { 
        id: userId, 
        associationId, 
        ...(antennaIds ? { memberships: { some: { antennaId: { in: antennaIds } } } } : {}) 
      } 
    });
    if (!user) throw new NotFoundException("Membre introuvable.");

    return this.prisma.user.update({ 
      where: { id: userId }, 
      data: { 
        ...(data.firstName !== undefined ? { firstName: data.firstName } : {}),
        ...(data.lastName !== undefined ? { lastName: data.lastName } : {}),
        ...(data.phone !== undefined ? { phone: data.phone } : {}),
        ...(data.city !== undefined ? { city: data.city } : {}),
        ...(data.country !== undefined ? { country: data.country } : {}),
        ...(data.postalCode !== undefined ? { postalCode: data.postalCode } : {}),
        ...(data.addressLine1 !== undefined ? { addressLine1: data.addressLine1 } : {}),
        ...(data.addressLine2 !== undefined ? { addressLine2: data.addressLine2 } : {}),
        ...(data.originSubPrefecture !== undefined ? { originSubPrefecture: data.originSubPrefecture } : {}),
        ...(data.originVillage !== undefined ? { originVillage: String(data.originVillage ?? '').trim() || null } : {}),
        ...(data.professionalStatus !== undefined ? { professionalStatus: data.professionalStatus } : {}),
        ...(data.function !== undefined ? { function: data.function } : {}),
        ...(data.birthDate !== undefined ? { birthDate: data.birthDate ? new Date(data.birthDate) : null } : {}),
        ...(data.placeOfBirth !== undefined ? { placeOfBirth: data.placeOfBirth } : {}),
        ...(data.birthCountry !== undefined ? { countryOfBirth: data.birthCountry } : {}),
      } 
    });
  }

  // --- GESTION DES COTISATIONS ---

  async listContributions(adminId: string, page: number, pageSize: number, status?: string, q?: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const skip = (page - 1) * pageSize;

    let contributionStatus: ContributionStatus | undefined = undefined;
    if (status) {
      contributionStatus = status === 'PENDING' ? ContributionStatus.PENDING_VALIDATION : (status as ContributionStatus);
    }

    const where: Prisma.ContributionWhereInput = { 
      associationId,
      ...(antennaIds ? { antennaId: { in: antennaIds } } : {}), 
      ...(contributionStatus ? { status: contributionStatus } : {}) 
    };
    if (q) { 
      where.OR = [
        { externalReference: { contains: q, mode: 'insensitive' } }, 
        { member: { lastName: { contains: q, mode: 'insensitive' } } }
      ]; 
    }

    const [items, total] = await Promise.all([
      this.prisma.contribution.findMany({ 
        where, 
        skip, 
        take: pageSize, 
        orderBy: { createdAt: 'desc' }, 
        include: { 
          member: true,
          submitter: { select: { firstName: true, lastName: true } }
        } 
      }),
      this.prisma.contribution.count({ where }),
    ]);

    return {
      items: items.map(c => ({ 
        ...memberMapper.contribution(c),
        member: c.member ? {
          id: c.member.id,
          firstName: c.member.firstName,
          lastName: c.member.lastName,
          email: c.member.email,
          phone: c.member.phone
        } : null,
        memberName: c.member ? `${c.member.firstName} ${c.member.lastName}` : 'Inconnu' 
      })),
      total, page, pageSize
    };
  }

  async validateContribution(contributionId: string, adminId: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const contribution = await this.prisma.contribution.findFirst({ 
      where: { 
        id: contributionId, 
        associationId,
        ...(antennaIds ? { antennaId: { in: antennaIds } } : {})
      },
      include: { member: true } 
    });

    if (!contribution) throw new NotFoundException("Cotisation introuvable.");
    await this.assertAssignmentFlag(adminId, antennaIds, 'canValidateContributions', contribution.antennaId);

    if (contribution.status === ContributionStatus.VALIDATED) {
      throw new ConflictException("Cette cotisation est déjà validée.");
    }
    if (contribution.status === ContributionStatus.CANCELLED) {
      throw new ConflictException("Cette cotisation a été annulée : elle ne peut plus être validée.");
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      // Réservation atomique de la transition : si une autre requête a validé
      // (ou annulé) entre-temps, count === 0 et on n'écrit RIEN dans le ledger.
      const claimed = await tx.contribution.updateMany({
        where: {
          id: contributionId,
          status: { notIn: [ContributionStatus.VALIDATED, ContributionStatus.CANCELLED] },
        },
        data: {
          status: ContributionStatus.VALIDATED,
          validatedAt: new Date(),
          validatedByUserId: adminId,
          rejectionReason: null,
          rejectedAt: null,
          rejectedByUserId: null,
        },
      });
      if (claimed.count === 0) {
        throw new ConflictException("Cette cotisation vient d'être traitée par un autre administrateur.");
      }

      const ledger = await tx.ledgerEntry.create({
        data: {
          associationId: contribution.associationId,
          antennaId: contribution.antennaId,
          contributionId: contribution.id,
          type: LedgerEntryType.CONTRIBUTION_IN,
          amount: contribution.amount,
          currency: contribution.currency,
          title: `Cotisation validée (${contribution.purpose})`,
          createdByUserId: adminId,
        },
      });

      return tx.contribution.update({
        where: { id: contributionId },
        data: { ledgerEntryId: ledger.id },
      });
    });

    await this.notifications.createForUser({
      associationId,
      userId: contribution.memberUserId,
      message: `Votre versement de ${contribution.amount} ${contribution.currency} a été validé.`,
      type: NotificationType.CONTRIBUTION_VALIDATED,
    });

    if (contribution.purpose === 'MEMBERSHIP_CARD') {
      const now = new Date();
      const nextYear = new Date();
      nextYear.setFullYear(now.getFullYear() + 1);

      await this.prisma.virtualCard.upsert({
        where: { userId: contribution.memberUserId },
        create: {
          userId: contribution.memberUserId,
          cardNumber: `LCD-${now.getFullYear()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
          issuedAt: now,
          expiresAt: nextYear,
          isLocked: false,
        },
        update: {
          issuedAt: now,
          expiresAt: nextYear,
          isLocked: false,
        }
      });

      await this.notifications.createForUser({
        associationId,
        userId: contribution.memberUserId,
        message: `Votre carte membre virtuelle a été générée et activée !`,
        type: NotificationType.SYSTEM_ALERT,
        title: 'Carte membre active',
      });
    }

    return updated;
  }

  async rejectContribution(contributionId: string, adminId: string, reason: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const contribution = await this.prisma.contribution.findFirst({ 
      where: { 
        id: contributionId, 
        associationId,
        ...(antennaIds ? { antennaId: { in: antennaIds } } : {})
      } 
    });
    if (!contribution) throw new NotFoundException("Cotisation introuvable.");
    await this.assertAssignmentFlag(adminId, antennaIds, 'canValidateContributions', contribution.antennaId);

    const cleanReason = typeof reason === 'string' ? reason.trim() : '';
    if (!cleanReason) throw new BadRequestException("Le motif du refus est obligatoire.");

    if (contribution.status === ContributionStatus.REJECTED) {
      throw new ConflictException("Cette cotisation est déjà refusée.");
    }
    if (contribution.status === ContributionStatus.CANCELLED) {
      throw new ConflictException("Cette cotisation a été annulée : elle ne peut plus être refusée.");
    }

    const wasValidated = contribution.status === ContributionStatus.VALIDATED;

    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.contribution.updateMany({
        where: {
          id: contributionId,
          status: { notIn: [ContributionStatus.REJECTED, ContributionStatus.CANCELLED] },
        },
        data: {
          status: ContributionStatus.REJECTED,
          rejectionReason: cleanReason,
          rejectedAt: new Date(),
          rejectedByUserId: adminId,
          // La cotisation n'est plus validée : on retire la trace de validation.
          validatedAt: null,
          validatedByUserId: null,
        },
      });
      if (claimed.count === 0) {
        throw new ConflictException("Cette cotisation vient d'être traitée par un autre administrateur.");
      }

      // Une cotisation VALIDATED a une écriture de ledger : on l'annule dans la
      // même transaction pour que le solde reste cohérent (cf. deleteContribution).
      if (wasValidated) {
        await tx.ledgerEntry.deleteMany({ where: { contributionId } });
        await tx.contribution.update({ where: { id: contributionId }, data: { ledgerEntryId: null } });
      }

      return tx.contribution.findUniqueOrThrow({ where: { id: contributionId } });
    });

    await this.notifications.createForUser({
      associationId,
      userId: updated.memberUserId,
      message: `Votre versement de ${updated.amount} ${updated.currency} a été refusé. Motif : ${cleanReason}`,
      type: NotificationType.CONTRIBUTION_REJECTED,
    });

    if (contribution.purpose === 'MEMBERSHIP_CARD') {
      await this._syncVirtualCardLock(contribution.memberUserId, associationId);
    }

    return updated;
  }

  async updateContribution(contributionId: string, adminId: string, amount: number) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const contribution = await this.prisma.contribution.findFirst({ 
      where: { 
        id: contributionId, 
        associationId,
        ...(antennaIds ? { antennaId: { in: antennaIds } } : {}) 
      } 
    });
    if (!contribution) throw new NotFoundException("Cotisation introuvable.");
    await this.assertAssignmentFlag(adminId, antennaIds, 'canValidateContributions', contribution.antennaId);

    const numeric = typeof amount === 'string' ? Number(amount) : amount;
    if (typeof numeric !== 'number' || !Number.isFinite(numeric) || numeric <= 0 || numeric >= 1e12) {
      throw new BadRequestException("Le montant doit être un nombre strictement positif.");
    }
    if (
      contribution.status === ContributionStatus.REJECTED ||
      contribution.status === ContributionStatus.CANCELLED
    ) {
      throw new ConflictException("Le montant d'une cotisation refusée ou annulée ne peut pas être modifié.");
    }
    const newAmount = new Prisma.Decimal(numeric.toFixed(2));

    return this.prisma.$transaction(async (tx) => {
      if (contribution.status === ContributionStatus.VALIDATED && contribution.ledgerEntryId) {
        await tx.ledgerEntry.update({
          where: { id: contribution.ledgerEntryId },
          data: { amount: newAmount },
        });
      }
      return tx.contribution.update({ 
        where: { id: contributionId }, 
        data: { amount: newAmount } 
      });
    });
  }

  async deleteContribution(contributionId: string, adminId: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const contribution = await this.prisma.contribution.findFirst({ 
      where: { 
        id: contributionId, 
        associationId,
        ...(antennaIds ? { antennaId: { in: antennaIds } } : {}) 
      } 
    });
    if (!contribution) throw new NotFoundException("Cotisation introuvable.");
    await this.assertAssignmentFlag(adminId, antennaIds, 'canValidateContributions', contribution.antennaId);

    if (contribution.status === ContributionStatus.VALIDATED) {
      // Cotisation VALIDATED : on ne l'efface JAMAIS (trace comptable). Elle passe
      // en CANCELLED (qui, qui, quand) et son écriture de ledger est retirée dans
      // la même transaction, ce qui rétablit le solde.
      await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.contribution.updateMany({
          where: { id: contributionId, status: ContributionStatus.VALIDATED },
          data: {
            status: ContributionStatus.CANCELLED,
            cancelledAt: new Date(),
            cancelledByUserId: adminId,
            ledgerEntryId: null,
          },
        });
        if (claimed.count === 0) {
          throw new ConflictException("Cette cotisation vient d'être modifiée par un autre administrateur.");
        }
        await tx.ledgerEntry.deleteMany({ where: { contributionId } });
      });

      await this.notifications.createForUser({
        associationId,
        userId: contribution.memberUserId,
        message: `Votre versement de ${contribution.amount} ${contribution.currency} a été annulé par l'administration.`,
        type: NotificationType.SYSTEM_ALERT,
        title: 'Versement annulé',
      });

      if (contribution.purpose === 'MEMBERSHIP_CARD') {
        await this._syncVirtualCardLock(contribution.memberUserId, associationId);
      }

      return { success: true, cancelled: true };
    }

    // Cotisation jamais validée (en attente, refusée, annulée, brouillon) : aucune
    // écriture de ledger ; suppression conservée comme avant.
    await this.prisma.contribution.delete({ where: { id: contributionId } });

    if (contribution.purpose === 'MEMBERSHIP_CARD') {
      await this._syncVirtualCardLock(contribution.memberUserId, associationId);
    }

    return { success: true };
  }

  // --- GESTION DES PROJETS ET PROPOSITIONS ---

  async listProjects(adminId: string, page: number, pageSize: number, status?: string, q?: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const skip = (page - 1) * pageSize;

    const where: Prisma.ProjectWhereInput = { 
      associationId,
      ...(status ? { status: normalizeProjectStatus(status) } : {}) 
    };

    const andConditions: Prisma.ProjectWhereInput[] = [];

    if (antennaIds) {
      andConditions.push({
        OR: [
          { antennaId: { in: antennaIds } },
          { status: { notIn: [ProjectStatus.PROPOSED, ProjectStatus.UNDER_REVIEW] } }
        ]
      });
    }

    if (q) { 
      andConditions.push({
        OR: [
          { title: { contains: q, mode: 'insensitive' } }, 
          { description: { contains: q, mode: 'insensitive' } }
        ]
      }); 
    }

    if (andConditions.length > 0) where.AND = andConditions;

    const [items, total] = await Promise.all([
      this.prisma.project.findMany({ 
        where, 
        skip, 
        take: pageSize, 
        orderBy: { createdAt: 'desc' },
        include: { attachments: { include: { file: true } } }
      }),
      this.prisma.project.count({ where }),
    ]);

    return { 
      items: items.map(p => {
        const mappedProject = memberMapper.project(p);
        return {
          ...mappedProject,
          attachments: p.attachments?.map(a => ({
            id: a.file.id,
            url: a.file.url
          })) || []
        };
      }), 
      total, 
      page, 
      pageSize, 
      totalPages: Math.ceil(total / pageSize) 
    };
  }

  async exportProjectPdf(projectId: string, adminId: string): Promise<Buffer> {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const project = await this.prisma.project.findFirst({
      where: { 
        id: projectId, 
        associationId,
        ...(antennaIds ? { 
          OR: [
            { antennaId: { in: antennaIds } },
            { status: { notIn: [ProjectStatus.PROPOSED, ProjectStatus.UNDER_REVIEW] } }
          ]
        } : {})
      },
      include: { attachments: { include: { file: true } } }
    });

    if (!project) throw new NotFoundException("Projet introuvable.");

    const PDFDocument = require('pdfkit');

    return new Promise(async (resolve, reject) => {
      try {
        const doc = new PDFDocument({ margin: 50, size: 'A4' });
        const buffers: Buffer[] = [];
        doc.on('data', buffers.push.bind(buffers));
        doc.on('end', () => resolve(Buffer.concat(buffers)));
        doc.on('error', reject);

        const addSection = (title: string, content: string | null | undefined) => {
          if (!content) return;
          doc.moveDown();
          doc.fontSize(14).font('Helvetica-Bold').fillColor('#1D4ED8').text(title);
          doc.moveDown(0.5);
          doc.fontSize(11).font('Helvetica').fillColor('#374151').text(content, { align: 'justify' });
        };

        const safeStringify = (val: any) => typeof val === 'string' ? val : JSON.stringify(val, null, 2);

        doc.fontSize(24).font('Helvetica-Bold').fillColor('#0F172A').text(project.title, { align: 'center' });
        doc.moveDown();

        doc.fontSize(12).font('Helvetica').fillColor('#6B7280');
        if (project.promoterName) doc.text(`Promoteur: ${project.promoterName}`, { align: 'center' });
        if (project.locationText) doc.text(`Localisation: ${project.locationText}`, { align: 'center' });
        doc.text(`Statut: ${project.status}`, { align: 'center' });
        doc.moveDown(2);

        addSection('Résumé', project.summary);
        addSection('Description Complète', project.description);
        addSection('Bénéficiaires Cibles', project.targetBeneficiaries);
        addSection('Impact sur la Population', project.populationImpact);
        addSection('Impact Environnemental', project.environmentalImpact);

        if (project.specificObjectives) addSection('Objectifs Spécifiques', safeStringify(project.specificObjectives));
        if (project.expectedResults) addSection('Résultats Attendus', safeStringify(project.expectedResults));
        if (project.successIndicators) addSection('Indicateurs de Succès', safeStringify(project.successIndicators));

        addSection("Méthode d'Implémentation", project.implementationMethod);
        addSection('Risques et Mitigations', project.risksAndMitigation);

        doc.moveDown();
        doc.fontSize(14).font('Helvetica-Bold').fillColor('#1D4ED8').text('Budget & Exécution');
        doc.moveDown(0.5);
        doc.fontSize(11).font('Helvetica').fillColor('#374151');
        doc.text(`Budget Prévu: ${project.budgetAmount ? project.budgetAmount.toString() : 'Non défini'}`);
        doc.text(`Budget Dépensé: ${project.amountSpent ? project.amountSpent.toString() : '0'}`);
        if (project.startDate) doc.text(`Date de début: ${project.startDate.toLocaleDateString('fr-FR')}`);
        if (project.endDate) doc.text(`Date de fin: ${project.endDate.toLocaleDateString('fr-FR')}`);

        if (project.attachments && project.attachments.length > 0) {
          doc.addPage();
          doc.fontSize(18).font('Helvetica-Bold').fillColor('#1D4ED8').text('Galerie Photos', { align: 'center' });
          doc.moveDown();

          for (const att of project.attachments) {
            if (att.file && att.file.url) {
              try {
                const response = await fetch(att.file.url);
                if (response.ok) {
                  const arrayBuffer = await response.arrayBuffer();
                  const buffer = Buffer.from(arrayBuffer);
                  doc.moveDown();
                  doc.image(buffer, { fit: [450, 350], align: 'center' });
                  doc.moveDown(2);
                }
              } catch (e) {
                console.error('Erreur image PDF:', e);
              }
            }
          }
        }
        doc.end();
      } catch (error) {
        reject(error);
      }
    });
  }

  async listProjectProposals(adminId: string, page: number, pageSize: number, status?: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const skip = (page - 1) * pageSize;
    const where: Prisma.ProjectProposalWhereInput = { 
      associationId,
      ...(antennaIds ? { antennaId: { in: antennaIds } } : {}), 
      ...(status ? { status: status as ProposalStatus } : {}) 
    };

    const [items, total] = await Promise.all([
      this.prisma.projectProposal.findMany({ where, skip, take: pageSize, orderBy: { createdAt: 'desc' }, include: { author: true } }),
      this.prisma.projectProposal.count({ where }),
    ]);

    return { 
      items: items.map(p => ({
        ...memberMapper.projectProposal(p),
        authorName: p.author ? `${p.author.firstName} ${p.author.lastName}` : 'Inconnu',
        estimatedBudget: p.estimatedBudget ? Number(p.estimatedBudget) : null
      })), 
      total, page, pageSize, totalPages: Math.ceil(total / pageSize) 
    };
  }

  async approveProjectProposal(proposalId: string, adminId: string, reviewComment?: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);

    const proposal = await this.prisma.projectProposal.findFirst({
      where: {
        id: proposalId,
        associationId,
        ...(antennaIds ? { antennaId: { in: antennaIds } } : {}),
      },
      include: { author: true },
    });

    if (!proposal) throw new NotFoundException('Proposition introuvable.');
    await this.assertAssignmentFlag(adminId, antennaIds, 'canManageProjects', proposal.antennaId);

    const currency = await resolveProjectCurrency(this.prisma, associationId, proposal.antennaId ?? antennaIds?.[0] ?? null);

    // 🔥 Atomique : la proposition est « réservée » (SUBMITTED / UNDER_REVIEW → APPROVED) et le projet créé dans la
    // même transaction, rattaché à sa proposition (`sourceProposalId`). Avant : deux écritures séparées, aucun
    // contrôle du statut (une proposition rejetée ou déjà approuvée pouvait être approuvée à nouveau → doublon).
    const { updated, project } = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.projectProposal.updateMany({
        where: { id: proposalId, associationId, status: { in: [ProposalStatus.SUBMITTED, ProposalStatus.UNDER_REVIEW] } },
        data: {
          status: ProposalStatus.APPROVED,
          reviewComment: reviewComment ?? null,
          reviewedByUserId: adminId,
          reviewedAt: new Date(),
        },
      });
      if (claimed.count !== 1) throw new ConflictException('Cette proposition a déjà été traitée.');

      const created = await tx.project.create({
        data: {
          associationId,
          antennaId: proposal.antennaId ?? antennaIds?.[0] ?? null,
          title: proposal.title,
          description: proposal.description,
          budgetAmount: proposal.estimatedBudget ?? null,
          currency,
          status: ProjectStatus.PROPOSED,
          sourceProposalId: proposal.id,
          createdByUserId: adminId,
        },
      });
      const fresh = await tx.projectProposal.findUniqueOrThrow({ where: { id: proposalId } });
      return { updated: fresh, project: created };
    });

    if (proposal.authorUserId) {
      await this.notifications.createForUserWithPush({
        associationId,
        userId: proposal.authorUserId,
        message: `Votre proposition de projet "${proposal.title}" a été approuvée !${reviewComment ? ` Commentaire : ${reviewComment}` : ''}`,
        type: NotificationType.PROJECT_PROPOSAL_APPROVED,
        title: '✅ Proposition approuvée',
        pushTitle: '✅ Proposition approuvée',
        pushBody: `Votre projet "${proposal.title}" est maintenant officiel.`,
      });
    }

    return {
      ...memberMapper.projectProposal(updated),
      project: memberMapper.project({ ...project, attachments: [] }),
    };
  }

  async rejectProjectProposal(proposalId: string, adminId: string, reviewComment?: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);

    const proposal = await this.prisma.projectProposal.findFirst({
      where: {
        id: proposalId,
        associationId,
        ...(antennaIds ? { antennaId: { in: antennaIds } } : {}),
      },
      include: { author: true },
    });

    if (!proposal) throw new NotFoundException('Proposition introuvable.');
    await this.assertAssignmentFlag(adminId, antennaIds, 'canManageProjects', proposal.antennaId);

    const claimed = await this.prisma.projectProposal.updateMany({
      where: { id: proposalId, associationId, status: { in: [ProposalStatus.SUBMITTED, ProposalStatus.UNDER_REVIEW] } },
      data: {
        status: ProposalStatus.REJECTED,
        reviewComment: reviewComment ?? null,
        reviewedByUserId: adminId,
        reviewedAt: new Date(),
      },
    });
    if (claimed.count !== 1) throw new ConflictException('Cette proposition a déjà été traitée.');
    const updated = await this.prisma.projectProposal.findUniqueOrThrow({ where: { id: proposalId } });

    if (proposal.authorUserId) {
      await this.notifications.createForUserWithPush({
        associationId,
        userId: proposal.authorUserId,
        message: `Votre proposition de projet "${proposal.title}" n'a pas été retenue.${reviewComment ? ` Motif : ${reviewComment}` : ''}`,
        type: NotificationType.PROJECT_PROPOSAL_REJECTED,
        title: '❌ Proposition rejetée',
        pushTitle: '❌ Proposition rejetée',
        pushBody: `Votre projet "${proposal.title}" n'a pas été retenu.`,
      });
    }

    return memberMapper.projectProposal(updated);
  }

  async createProject(adminId: string, data: any) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);

    const safeStatus = normalizeProjectStatus(data.status);
    if (typeof data.title !== 'string' || !data.title.trim()) {
      throw new BadRequestException('Le titre du projet est obligatoire.');
    }

    const targetAntennaId = await this.resolveOptionalAntennaId(antennaIds, data.antennaId);
    await this.assertAssignmentFlag(adminId, antennaIds, 'canManageProjects', targetAntennaId);
    const currency = await resolveProjectCurrency(this.prisma, associationId, targetAntennaId, data.currency);

    const project = await this.prisma.project.create({
      data: { 
        associationId,
        antennaId: targetAntennaId,
        title: data.title.trim(),
        summary: data.summary,
        description: data.description ?? data.summary ?? '',
        locationText: data.locationText,
        promoterName: data.promoterName,
        targetBeneficiaries: data.targetBeneficiaries,
        populationImpact: data.populationImpact,
        environmentalImpact: data.environmentalImpact,
        implementationMethod: data.implementationMethod,
        risksAndMitigation: data.risksAndMitigation,
        specificObjectives: data.specificObjectives,
        expectedResults: data.expectedResults,
        successIndicators: data.successIndicators,
        startDate: datePatch(data.startsAt, 'Date de début') ?? null,
        endDate: datePatch(data.endsAt, 'Date de fin') ?? null,
        status: safeStatus || ProjectStatus.APPROVED,
        createdByUserId: adminId,
        currency,
        budgetAmount: moneyPatch(data.budgetPlanned, 'Budget prévu') ?? null,
        amountSpent: moneyPatch(data.budgetSpent, 'Budget dépensé') ?? new Prisma.Decimal(0),
        attachments: {
          create: (data.photoIds || []).map((fileId: string) => ({ fileId }))
        }
      }
    });

    await this.notifications.notifySuperAdmins(
      associationId,
      `Un nouveau projet "${project.title}" a été lancé.`,
      NotificationType.PROJECT_CREATED
    );

    return project;
  }

  // 🔥 CORRIGÉ (v1.4) : cf. commentaire en tête de fichier — le bloc
  // deleteMany/createMany des pièces jointes est désormais correct.
  async updateProject(projectId: string, adminId: string, data: any) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const project = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        associationId,
        ...(antennaIds ? { antennaId: { in: antennaIds } } : {}),
      },
    });
    if (!project) throw new NotFoundException('Projet introuvable.');
    await this.assertAssignmentFlag(adminId, antennaIds, 'canManageProjects', project.antennaId);

    const safeStatus = normalizeProjectStatus(data.status);
    assertProjectTransition(project.status, safeStatus);
    // « À valider » → décision du bureau : un admin d'antenne ne peut pas valider lui-même (ni ré-ouvrir) un projet.
    if (antennaIds && project.status === ProjectStatus.UNDER_REVIEW && safeStatus && safeStatus !== project.status) {
      throw new ForbiddenException('La validation de ce projet est réservée au bureau (Super Admin).');
    }

    const updated = await this.prisma.project.update({
      where: { id: projectId },
      data: {
        title:                data.title,
        summary:              data.summary,
        description:          data.description,
        locationText:         data.locationText,
        promoterName:         data.promoterName,
        targetBeneficiaries:  data.targetBeneficiaries,
        populationImpact:     data.populationImpact,
        environmentalImpact:  data.environmentalImpact,
        implementationMethod: data.implementationMethod,
        risksAndMitigation:   data.risksAndMitigation,
        specificObjectives:   data.specificObjectives,
        expectedResults:      data.expectedResults,
        successIndicators:    data.successIndicators,
        status:               safeStatus,
        archivedAt:           archivedAtFor(safeStatus, project.status),
        startDate:  datePatch(data.startsAt, 'Date de début'),
        endDate:    datePatch(data.endsAt, 'Date de fin'),
        budgetAmount: moneyPatch(data.budgetPlanned, 'Budget prévu'),
        amountSpent:  moneyPatch(data.budgetSpent, 'Budget dépensé'),
        amountRaised: moneyPatch(data.budgetRaised, 'Fonds collectés'),
      },
    });

    // 🔥 CORRIGÉ (v1.4) : deleteMany doit s'exécuter dès que photoIds est
    // fourni, même vide (= toutes les photos ont été retirées). Avant, la
    // condition `data.photoIds.length > 0` sautait tout le bloc quand on
    // supprimait la dernière photo restante — l'ancienne pièce jointe
    // restait en base et réapparaissait au chargement suivant. Seul le
    // createMany (recréation) reste conditionné à un tableau non vide.
    if (Array.isArray(data.photoIds)) {
      await this.prisma.projectAttachment.deleteMany({ where: { projectId } });
      if (data.photoIds.length > 0) {
        await this.prisma.projectAttachment.createMany({
          data: data.photoIds.map((fileId: string) => ({ projectId, fileId })),
        });
      }
    }

    return updated;
  }

  async deleteProject(projectId: string, adminId: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const project = await this.prisma.project.findFirst({ 
      where: { 
        id: projectId, 
        associationId,
        ...(antennaIds ? { antennaId: { in: antennaIds } } : {}) 
      } 
    });
    if (!project) throw new NotFoundException("Projet introuvable.");
    await this.assertAssignmentFlag(adminId, antennaIds, 'canManageProjects', project.antennaId);
    await assertProjectDeletable(this.prisma, projectId);
    return this.prisma.project.delete({ where: { id: projectId } });
  }

  // --- GESTION DES DOCUMENTS ---

  async listDocuments(adminId: string, page: number, pageSize: number, q?: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const skip = (page - 1) * pageSize;
    const where: Prisma.DocumentWhereInput = { 
      associationId,
      ...(antennaIds ? { antennaId: { in: antennaIds } } : {}) 
    };

    if (q) {
      where.OR = [{ title: { contains: q, mode: 'insensitive' } }, { description: { contains: q, mode: 'insensitive' } }];
    }

    const [items, total] = await Promise.all([
      this.prisma.document.findMany({ where, skip, take: pageSize, orderBy: { createdAt: 'desc' }, include: { file: true } }),
      this.prisma.document.count({ where }),
    ]);

    return { items: items.map(d => memberMapper.documentItem(d)), total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  async createDocument(adminId: string, data: any) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);

    const targetAntennaId = await this.resolveOptionalAntennaId(antennaIds, data.antennaId);

    const doc = await this.prisma.document.create({
      data: {
        title: data.title,
        description: data.description,
        fileId: data.fileId,
        antennaId: targetAntennaId,
        associationId,
        uploadedByUserId: adminId, 
        publishedAt: new Date(),
        visibility: 'ALL'
      },
    });

    await this.notifications.notifySuperAdmins(associationId, `Nouveau document : "${doc.title}".`, NotificationType.DOCUMENT_PUBLISHED);
    return doc;
  }

  async deleteDocument(documentId: string, adminId: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const doc = await this.prisma.document.findFirst({ 
      where: { 
        id: documentId, 
        associationId,
        ...(antennaIds ? { antennaId: { in: antennaIds } } : {}) 
      } 
    });
    if (!doc) throw new NotFoundException("Document introuvable.");
    return this.prisma.document.delete({ where: { id: documentId } });
  }

  // --- GESTION DES CONTENUS (ANNONCES) ---

  async listContents(adminId: string, page: number, pageSize: number, q?: string, status?: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const skip = (page - 1) * pageSize;
    const where: Prisma.NewsPostWhereInput = { 
      associationId,
      ...(antennaIds ? { antennaId: { in: antennaIds } } : {}), 
      ...(status ? { status: status as PostStatus } : {}) 
    };

    if (q) {
      where.OR = [{ title: { contains: q, mode: 'insensitive' } }, { content: { contains: q, mode: 'insensitive' } }];
    }

    const [items, total] = await Promise.all([
      this.prisma.newsPost.findMany({ 
        where, 
        skip, 
        take: pageSize, 
        orderBy: { createdAt: 'desc' }, 
        include: { coverImageFile: true, attachments: { include: { file: true } } } 
      }),
      this.prisma.newsPost.count({ where }),
    ]);    

    return {
      items: items.map(c => ({
        ...memberMapper.contentPost({ ...c, body: c.content }),
        coverFileAssetId: c.coverImageFileId,
        coverImageFileId: c.coverImageFileId,
        coverImageFile: c.coverImageFile ? { url: c.coverImageFile.url } : null,
        attachments: c.attachments?.map(att => ({ id: att.file.id, url: att.file.url })) || []
      })),
      total, page, pageSize, totalPages: Math.ceil(total / pageSize)
    };
  }

  async createContent(adminId: string, data: any) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);

    const targetAntennaId = await this.resolveOptionalAntennaId(antennaIds, data.antennaId);
    await this.assertAssignmentFlag(adminId, antennaIds, 'canManageContent', targetAntennaId);

    const post = await this.prisma.newsPost.create({
      data: {
        title: data.title,
        content: data.content || data.body || '',
        status: data.status || PostStatus.DRAFT,
        coverImageFileId: data.coverImageFileId || data.coverFileAssetId || null,
        antennaId: targetAntennaId,
        associationId,
        createdByUserId: adminId,
        scope: targetAntennaId ? 'ANTENNA' : 'GLOBAL',
        ...(data.status === PostStatus.PUBLISHED ? { publishedAt: new Date(), publishedByUserId: adminId } : {}),
        attachments: data.imageIds?.length > 0 ? {
          create: data.imageIds.slice(0, 3).map((fileId: string) => ({ fileId }))
        } : undefined
      },
    });

    if (post.status === PostStatus.PUBLISHED) {
      await this.notifications.notifySuperAdmins(associationId, `Nouveau contenu publié : "${post.title}".`, NotificationType.NEWS_PUBLISHED);
    }

    return post;
  }

  async updateContent(contentId: string, adminId: string, data: any) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const post = await this.prisma.newsPost.findFirst({ 
      where: { 
        id: contentId, 
        associationId,
        ...(antennaIds ? { antennaId: { in: antennaIds } } : {}) 
      } 
    });
    if (!post) throw new NotFoundException("Contenu introuvable.");
    await this.assertAssignmentFlag(adminId, antennaIds, 'canManageContent', post.antennaId);

    const imageId = data.coverImageFileId !== undefined ? data.coverImageFileId : data.coverFileAssetId;

    if (data.imageIds !== undefined) {
      await this.prisma.newsPostAttachment.deleteMany({ where: { newsPostId: contentId }});
    }

    return this.prisma.newsPost.update({
      where: { id: contentId },
      data: {
        title: data.title,
        content: data.content ?? data.body,
        status: data.status,
        ...(imageId !== undefined ? { coverImageFileId: imageId } : {}),
        ...(data.imageIds?.length > 0 ? {
          attachments: {
            create: data.imageIds.slice(0, 3).map((fileId: string) => ({ fileId }))
          }
        } : {})
      },
    });
  }

  async deleteContent(contentId: string, adminId: string) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const post = await this.prisma.newsPost.findFirst({ 
      where: { 
        id: contentId, 
        associationId,
        ...(antennaIds ? { antennaId: { in: antennaIds } } : {}) 
      } 
    });
    if (!post) throw new NotFoundException("Contenu introuvable.");
    await this.assertAssignmentFlag(adminId, antennaIds, 'canManageContent', post.antennaId);
    return this.prisma.newsPost.delete({ where: { id: contentId } });
  }

  // --- NOTIFICATIONS ---
  async listNotifications(adminId: string, page: number, pageSize: number) {
    const { antennaIds, associationId } = await this.getAdminContext(adminId);
    const skip = (page - 1) * pageSize;

    const where: Prisma.NotificationWhereInput = { 
      associationId,
      ...(antennaIds ? { antennaId: { in: antennaIds } } : {}) 
    };

    const [items, total] = await Promise.all([
      this.prisma.notification.findMany({ where, skip, take: pageSize, orderBy: { createdAt: 'desc' } }),
      this.prisma.notification.count({ where }),
    ]);

    return { 
      items: items.map(n => memberMapper.notification(n)), 
      total, page, pageSize, totalPages: Math.ceil(total / pageSize)
    };
  }
}