//backend/src/modules/member/member.service.ts
// v+ — 🆕 Le rattrapage d'avant l'inscription respecte le réglage de l'association (modules/prior-months).
// v+ — 🆕 Rattrapage facultatif des mois d'avant l'inscription (`coversPriorMonths`, cf. contribution-lateness.util.ts).
// v+ — 🔥 CORRIGÉ (30/12/2026) : Numéros de téléphone : indicatif du pays ajouté automatiquement, un numéro par compte.
//
// v2.3 — 🔥 CORRIGÉ (retard de cotisation) : les trois fonctions de calcul (mois couverts, retard, plus ancien mois
//   impayé) recopiées ici vivent désormais dans common/utils/contribution-lateness.util.ts (règle unique pour tout le
//   code). Le MOIS DE CRÉATION du compte est le mois de départ du membre : un versement rattaché à un mois antérieur
//   (ex. compte créé en juin, 12 € rattachés à « janvier ») n'est plus perdu — il est compté à partir de juin, et
//   createContribution() enregistre directement ce mois (jamais avant la création du compte). Avant : ce membre
//   restait « en retard » de juillet à novembre alors qu'il avait payé.
//
// v+ — 🔥 CORRIGÉ : le village d'origine est désormais lu et enregistré avec le profil (`users.originVillage`).
//
// v2.2 — 🔥 CORRIGÉ (« Vue d'ensemble » / solde global) : getAssociationBalanceSummary()
//   additionnait TOUTES les cotisations validées sans tenir compte de la devise (GNF,
//   XOF, EUR… mélangés puis affichés en euros), ignorait dépenses et virements, et
//   renvoyait l'heure courante comme « dernière mise à jour ». Désormais : totaux
//   PAR DEVISE (cotisations validées, dépenses, solde du ledger — même source de vérité que
//   les tableaux de bord) dans `currencies`, et date réelle du dernier mouvement.
//   Rétrocompatible : totalValidatedContributionsAmount / currency / lastUpdatedAt gardent
//   leur nom (montant dans la devise principale uniquement, jamais un mélange).
//
// v2.1 — 🔥 CORRIGÉ (concurrence / cohérence argent) : updateMyContribution et
//   deleteMyContribution lisaient le statut PENDING hors transaction puis
//   écrivaient sans condition. Si un admin validait la cotisation entre-temps
//   (écriture de ledger créée avec l'ancien montant), le membre pouvait encore
//   en changer le montant (cotisation ≠ ledger, silencieusement) ou la
//   supprimer. Les deux opérations sont maintenant conditionnées au statut
//   PENDING_VALIDATION de façon atomique (updateMany / deleteMany) ; 409 clair
//   sinon. Le nouveau montant est aussi borné (fini, > 0, < 1e12).
//   createProjectProposal / updateProjectProposal : la pièce jointe (attachmentFileAssetId) doit
//   appartenir à l'association du membre (avant : n'importe quel identifiant).
//
// v2.0 — 🔥 CORRIGÉ (15/08) : listLateMembers() (panneau "Retardataires ·
//   +3 mois" côté membre) excluait de vrais retardataires de son antenne.
//   Deux causes cumulées :
//   1) getMeOrThrow() ne retenait la ligne Membership du membre connecté
//      QUE si isPrimary===true, sans filtrer sur status. Si cette ligne
//      était mal marquée (isPrimary=false alors qu'elle est la seule),
//      me.antennaId retombait sur null → tout le filtrage par antenne en
//      aval (listLateMembers, createContribution, etc.) était cassé en
//      silence. Un membre n'ayant qu'une seule antenne de toute façon,
//      on ne filtre plus du tout sur isPrimary ici : on la préfère si elle
//      existe, sinon repli sur la première ligne disponible.
//   2) listLateMembers() interrogeait Membership avec un double filtre
//      status==='APPROVED' ET isPrimary===true — un AUTRE membre de la même
//      antenne, dont l'adhésion est encore PENDING (pas encore validée par
//      l'admin), disparaissait totalement de la liste alors qu'il doit au
//      contraire y apparaître (une adhésion non validée n'est clairement
//      pas "à jour"). Réécrit pour interroger User directement
//      (status===ACTIVE) avec `memberships: { some: { antennaId } }`, sans
//      condition sur isPrimary/status de cette ligne — exactement le même
//      pattern que admin.service.ts::listLateMembers(), qui affichait
//      déjà correctement ces mêmes membres côté admin.
//
// 🔥 MODIFIÉ (connexion par téléphone) : le téléphone est contrôlé s'il sert d'identifiant ; un membre sans
//   e-mail peut en ajouter un depuis son profil.
//
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  ContributionStatus,
  ProjectStatus,
  ProposalStatus,
  PostStatus,
  UserStatus,
  PaymentMethod,
  ContributionPurpose,
  NotificationType,
  CurrencyCode,
  LedgerEntryType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { memberMapper } from './member.mapper';
import { MemberProfileUpdateDto } from './dto/member-profile-update.dto';
import { MemberPreferencesUpdateDto } from './dto/member-preferences-update.dto';
import { CreateMemberContributionDto } from './dto/create-member-contribution.dto';
import { MemberContributionsQueryDto } from './dto/member-contributions-query.dto';
import { LateMembersQueryDto } from './dto/late-members-query.dto';
import { MemberProjectsQueryDto } from './dto/member-projects-query.dto';
import { CreateProjectProposalDto } from './dto/create-project-proposal.dto';
import { MemberProjectProposalsQueryDto } from './dto/member-project-proposals-query.dto';
import { MemberDocumentsQueryDto } from './dto/member-documents-query.dto';
import { MemberContentsQueryDto } from './dto/member-contents-query.dto';
import { PaginatedResponseDto } from '../../common/dto/paginated-response.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { PushSubscriptionDto } from './dto/push-subscription.dto';
import { LedgerService } from '../ledger/ledger.service';
import {
  buildCoveredMonths,
  anchorReference,
  computeLateMonths,
  findEarliestUncoveredMonth,
  startMonthOf,
  type MonthRef,
} from '../../common/utils/contribution-lateness.util';
import { priorMonthsRefusal } from '../prior-months/prior-months-policy';
import { readPriorMonthsSettings } from '../prior-months/prior-months-settings';
import { identifierChanges } from '../accounts/identifiers.db';

@Injectable()
export class MemberService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly ledger: LedgerService,
  ) {}

  // ─── getPricingMap ────────────────────────────────────────────────────────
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

  // ─── getMeOrThrow ─────────────────────────────────────────────────────────

  async getMeOrThrow(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        status: true,
        associationId: true,
        // 🔥 CORRIGÉ (v2.0) : ne filtre plus sur isPrimary — un membre (rôle
        // MEMBER, à la différence d'un admin) n'appartient qu'à une seule
        // antenne, donc son unique ligne Membership doit toujours être
        // retenue, même si le flag isPrimary est mal renseigné en base.
        // Filtrer dessus pouvait renvoyer memberships=[] et donc
        // antennaId=null pour un membre pourtant bien rattaché à une
        // antenne — cassant en cascade tout filtrage par antenne en aval
        // (listLateMembers, createContribution, etc.).
        memberships: {
          select: { antennaId: true, isPrimary: true },
        },
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        city: true,
        country: true,
        addressLine1: true,
        addressLine2: true,
        postalCode: true,
        originSubPrefecture: true,
        originVillage: true,
        function: true,
        professionalStatus: true,
        birthDate: true,
        placeOfBirth: true,
        countryOfBirth: true,
        createdAt: true,
        updatedAt: true,
        profilePhoto: { select: { url: true } },
      },
    });

    if (!user || !user.associationId) {
      throw new NotFoundException('Utilisateur ou association introuvable');
    }

    // Préfère la ligne marquée isPrimary si elle existe (utile si jamais un
    // membre finit avec plusieurs lignes historiques), sinon repli sur la
    // première disponible — un membre n'a de toute façon qu'une seule
    // antenne réelle.
    const membership = user.memberships.find((m) => m.isPrimary) ?? user.memberships[0];

    return {
      ...user,
      associationId: user.associationId,
      antennaId: membership?.antennaId || null,
    };
  }

  // ─── getDashboard ─────────────────────────────────────────────────────────
  // ⚠️ NOTE (harmonisation) : code mort, non branché sur /member/dashboard
  // (voir DashboardMemberService.getMemberDashboard()). Laissé tel quel.

  async getDashboard(userId: string) {
    const me = await this.getMeOrThrow(userId);

    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();

    const [
      totalMyContributions,
      activeProjects,
      virtualCard,
      allAntennas,
      myRegularContributions,
      lastContribution,
      currentYearCard,
      allPricing,
    ] = await Promise.all([
      this.prisma.contribution.aggregate({
        where: {
          associationId: me.associationId,
          memberUserId: userId,
          status: ContributionStatus.VALIDATED,
        },
        _sum: { amount: true },
      }),
      this.prisma.project.count({
        where: {
          associationId: me.associationId,
          status: ProjectStatus.IN_PROGRESS,
        },
      }),
      this.prisma.virtualCard.findUnique({
        where: { userId },
        include: {
          user: {
            include: {
              memberships: { include: { antenna: true } },
              profilePhoto: true,
            },
          },
        },
      }),
      this.prisma.antenna.findMany({
        where: { associationId: me.associationId, isActive: true },
        select: { id: true, name: true, defaultCurrency: true },
      }),
      this.prisma.contribution.findMany({
        where: {
          associationId: me.associationId,
          memberUserId: userId,
          status: ContributionStatus.VALIDATED,
          purpose: {
            in: [ContributionPurpose.REGULAR_QUOTA, ContributionPurpose.LATE_QUOTA],
          },
        },
        select: {
          monthReference: true,
          yearReference: true,
          coversPriorMonths: true,
          validatedAt: true,
          createdAt: true,
          amount: true,
        },
      }),
      this.prisma.contribution.findFirst({
        where: {
          associationId: me.associationId,
          memberUserId: userId,
          status: ContributionStatus.VALIDATED,
        },
        orderBy: { validatedAt: 'desc' },
        select: { validatedAt: true, createdAt: true },
      }),
      this.prisma.contribution.findFirst({
        where: {
          associationId: me.associationId,
          memberUserId: userId,
          status: ContributionStatus.VALIDATED,
          purpose: ContributionPurpose.MEMBERSHIP_CARD,
          yearReference: currentYear,
        },
        select: { id: true },
      }),
      this.getPricingMap(me.associationId),
    ]);

    const myAntenna  = allAntennas.find((a) => a.id === me.antennaId);
    const myCurrency = myAntenna?.defaultCurrency ?? 'EUR';
    const monthlyPrice =
      Number(allPricing[myCurrency]?.monthlyQuota) ||
      Number(allPricing['EUR']?.monthlyQuota)       ||
      0;

    const coveredMonths   = buildCoveredMonths(myRegularContributions, monthlyPrice, me.createdAt);
    const lateMonths      = computeLateMonths(coveredMonths, me.createdAt);
    const currentMonthKey = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;

    const myLastContributionAt = lastContribution
      ? (lastContribution.validatedAt ?? lastContribution.createdAt).toISOString()
      : null;

    const antennaBalances = await Promise.all(
      allAntennas.map(async (ant) => {
        const currency = ant.defaultCurrency || 'EUR';
        const { totalByCurrency } = await this.ledger.getBalances(me.associationId, ant.id);

        return {
          id: ant.id,
          name: ant.name,
          balance: totalByCurrency[currency] ?? 0,
          currency,
        };
      }),
    );

    let cardData = null;
    if (virtualCard && virtualCard.user.associationId === me.associationId) {
      cardData = {
        cardNumber: virtualCard.cardNumber,
        isLocked: virtualCard.isLocked,
        expiresAt: virtualCard.expiresAt
          ? virtualCard.expiresAt.toISOString()
          : null,
        qrToken: virtualCard.qrToken,
        antennaName:
          virtualCard.user.memberships[0]?.antenna?.name || 'Inconnue',
        user: {
          firstName: virtualCard.user.firstName,
          lastName: virtualCard.user.lastName,
          birthDate: virtualCard.user.birthDate
            ? virtualCard.user.birthDate.toISOString()
            : null,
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

    return {
      user: memberMapper.userSummary(me as any),
      stats: {
        myTotalContributions: Number(totalMyContributions._sum.amount ?? 0),
        activeProjects,
        lateMonths,
        myLastContributionAt,
        currentMonthCovered: coveredMonths.has(currentMonthKey),
        hasValidMembershipCard: !!currentYearCard,
      },
      virtualCard: cardData,
      antennaBalances,
    };
  }

  // ─── ensureMemberActiveEnough ─────────────────────────────────────────────

  private ensureMemberActiveEnough(status: UserStatus): void {
    if (status !== UserStatus.ACTIVE) {
      throw new ForbiddenException(
        'Compte non actif. Attendez la validation admin.',
      );
    }
  }

  // ─── updateProfile ────────────────────────────────────────────────────────

  async updateProfile(userId: string, dto: MemberProfileUpdateDto) {
    const me = await this.getMeOrThrow(userId);

    const current = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, email: true, phone: true },
    });
    // Un membre ne peut qu'AJOUTER un e-mail s'il n'en a pas ; en changer reste impossible ici, comme avant.
    const identifiers = await identifierChanges(this.prisma, current, {
      phone: dto.phone,
      country: dto.country,
      ...(!current.email && dto.email ? { email: dto.email } : {}),
    });

    const updated = await this.prisma.user.update({
      where: { id: userId, associationId: me.associationId },
      data: {
        ...(dto.firstName !== undefined ? { firstName: dto.firstName.trim() } : {}),
        ...(dto.lastName !== undefined ? { lastName: dto.lastName.trim() } : {}),
        ...identifiers,
        ...(dto.addressLine1 !== undefined
          ? { addressLine1: dto.addressLine1.trim() || null }
          : {}),
        ...(dto.addressLine2 !== undefined
          ? { addressLine2: dto.addressLine2.trim() || null }
          : {}),
        ...(dto.city !== undefined ? { city: dto.city.trim() || null } : {}),
        ...(dto.country !== undefined ? { country: dto.country.trim() || null } : {}),
        ...(dto.function !== undefined
          ? { function: dto.function.trim() || null }
          : {}),
        ...(dto.professionalStatus !== undefined
          ? { professionalStatus: dto.professionalStatus.trim() || null }
          : {}),
        ...(dto.originSubPrefecture !== undefined
          ? { originSubPrefecture: dto.originSubPrefecture.trim() || null }
          : {}),
        ...(dto.originVillage !== undefined
          ? { originVillage: dto.originVillage.trim() || null }
          : {}),
        ...(dto.placeOfBirth !== undefined
          ? { placeOfBirth: dto.placeOfBirth.trim() || null }
          : {}),
        ...(dto.countryOfBirth !== undefined
          ? { countryOfBirth: dto.countryOfBirth.trim() || null }
          : {}),
        ...(dto.postalCode !== undefined
          ? { postalCode: dto.postalCode.trim() || null }
          : {}),
        ...(dto.birthDate !== undefined
          ? { birthDate: dto.birthDate ? new Date(dto.birthDate) : null }
          : {}),
      },
    });

    return memberMapper.userSummary(updated as any);
  }

  // ─── updatePreferences ────────────────────────────────────────────────────

  async updatePreferences(userId: string, dto: MemberPreferencesUpdateDto) {
    await this.getMeOrThrow(userId);

    await this.prisma.userNotificationPreference.upsert({
      where: { userId },
      create: {
        userId,
        emailEnabled: dto.emailNotifications ?? true,
        smsEnabled: dto.smsNotifications ?? false,
        pushEnabled: dto.pushNotifications ?? false,
      },
      update: {
        ...(dto.emailNotifications !== undefined
          ? { emailEnabled: dto.emailNotifications }
          : {}),
        ...(dto.smsNotifications !== undefined
          ? { smsEnabled: dto.smsNotifications }
          : {}),
        ...(dto.pushNotifications !== undefined
          ? { pushEnabled: dto.pushNotifications }
          : {}),
      },
    });

    return { ok: true as const };
  }

  // ─── subscribeToPushNotifications ────────────────────────────────────────

  async subscribeToPushNotifications(userId: string, dto: PushSubscriptionDto) {
    await this.prisma.pushSubscription.upsert({
      where: { endpoint: dto.endpoint },
      create: {
        userId,
        endpoint: dto.endpoint,
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
      },
      update: {
        userId,
        p256dh: dto.keys.p256dh,
        auth: dto.keys.auth,
      },
    });
    return { message: 'Abonnement push enregistré avec succès.' };
  }

  // ─── searchMembers ────────────────────────────────────────────────────────

  async searchMembers(userId: string, q: string) {
    const me = await this.getMeOrThrow(userId);
    if (!q || q.trim().length < 2) return [];

    const [association, allPricing] = await Promise.all([
      this.prisma.association.findUnique({
        where: { id: me.associationId },
        select: { defaultCurrency: true },
      }),
      this.getPricingMap(me.associationId),
    ]);

    const users = await this.prisma.user.findMany({
      where: {
        associationId: me.associationId,
        role: 'MEMBER',
        status: 'ACTIVE',
        id: { not: me.id },
        OR: [
          { firstName: { contains: q, mode: Prisma.QueryMode.insensitive } },
          { lastName: { contains: q, mode: Prisma.QueryMode.insensitive } },
          { email: { contains: q, mode: Prisma.QueryMode.insensitive } },
          { phone: { contains: q, mode: Prisma.QueryMode.insensitive } },
        ],
      },
      take: 10,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        createdAt: true,
        memberships: {
          where: { isPrimary: true, status: 'APPROVED' },
          take: 1,
          select: {
            antenna: {
              select: { id: true, name: true, defaultCurrency: true },
            },
          },
        },
        contributions: {
          where: {
            status: ContributionStatus.VALIDATED,
            purpose: { in: [ContributionPurpose.REGULAR_QUOTA, ContributionPurpose.LATE_QUOTA] },
          },
          select: {
            monthReference: true,
            yearReference: true,
            coversPriorMonths: true,
            validatedAt: true,
            createdAt: true,
            amount: true,
          },
        },
      },
    });

    return users.map((u) => {
      const antenna = u.memberships[0]?.antenna;
      const currency = antenna?.defaultCurrency ?? association?.defaultCurrency ?? 'EUR';
      const monthlyPrice = Number(allPricing[currency]?.monthlyQuota) || 0;
      const covered = buildCoveredMonths(u.contributions, monthlyPrice, u.createdAt);
      const earliest = findEarliestUncoveredMonth(covered, u.createdAt);

      return {
        id: u.id,
        firstName: u.firstName,
        lastName: u.lastName,
        email: u.email,
        phone: u.phone,
        antennaId: antenna?.id ?? null,
        antennaName: antenna?.name ?? null,
        currency,
        earliestUnpaidMonth: earliest?.month ?? null,
        earliestUnpaidYear: earliest?.year ?? null,
        memberSinceMonth: startMonthOf(u.createdAt).month,
        memberSinceYear: startMonthOf(u.createdAt).year,
      };
    });
  }

  // ─── createContribution ───────────────────────────────────────────────────

  async createContribution(userId: string, dto: CreateMemberContributionDto) {
    const me = await this.getMeOrThrow(userId);
    this.ensureMemberActiveEnough(me.status);

    if (!me.associationId || !me.antennaId) {
      throw new BadRequestException(
        'Utilisateur non rattaché à une association / antenne.',
      );
    }

    let finalMemberId = me.id;
    let finalAntennaId = me.antennaId;
    let submitterId: string | null = null;

    if (dto.targetMemberId && dto.targetMemberId !== me.id) {
      const target = await this.prisma.user.findFirst({
        where: {
          id: dto.targetMemberId,
          associationId: me.associationId,
          role: 'MEMBER',
          status: 'ACTIVE',
        },
        include: { memberships: true },
      });
      if (!target) throw new NotFoundException('Membre tiers introuvable ou inactif.');
      finalMemberId = target.id;
      submitterId = me.id;
      const primaryMembership =
        target.memberships.find((m) => m.isPrimary) || target.memberships[0];
      if (primaryMembership?.antennaId) finalAntennaId = primaryMembership.antennaId;
    }

    const [association, finalAntenna, allPricing] = await Promise.all([
      this.prisma.association.findUnique({
        where: { id: me.associationId },
        select: { defaultCurrency: true },
      }),
      this.prisma.antenna.findUnique({
        where: { id: finalAntennaId },
        select: { defaultCurrency: true },
      }),
      this.getPricingMap(me.associationId),
    ]);

    const resolvedCurrency: CurrencyCode =
      finalAntenna?.defaultCurrency ?? association?.defaultCurrency ?? CurrencyCode.EUR;

    const localPricing = allPricing[resolvedCurrency] || {
      monthlyQuota: 0,
      membershipCard: 0,
    };
    const monthlyPrice = Number(localPricing.monthlyQuota) || 0;
    const cardPrice = Number(localPricing.membershipCard) || 0;

    const purpose =
      (dto.purpose as ContributionPurpose) || ContributionPurpose.REGULAR_QUOTA;
    const totalAmount = Number(dto.amount);

    let boundMonth = new Date().getMonth() + 1;
    let boundYear = new Date().getFullYear();
    // Mois de création du compte du bénéficiaire = mois de départ : un versement ne commence jamais avant.
    let startMonth: MonthRef | null = null;

    if (
      purpose === ContributionPurpose.REGULAR_QUOTA ||
      purpose === ContributionPurpose.LATE_QUOTA ||
      (purpose === ContributionPurpose.MEMBERSHIP_CARD && cardPrice > 0)
    ) {
      const beneficiary = await this.prisma.user.findUnique({
        where: { id: finalMemberId },
        select: {
          createdAt: true,
          contributions: {
            where: {
              status: ContributionStatus.VALIDATED,
              purpose: {
                in: [ContributionPurpose.REGULAR_QUOTA, ContributionPurpose.LATE_QUOTA],
              },
            },
            select: {
              monthReference: true,
              yearReference: true,
              coversPriorMonths: true,
              validatedAt: true,
              createdAt: true,
              amount: true,
            },
          },
        },
      });

      if (beneficiary) {
        startMonth = startMonthOf(beneficiary.createdAt);
        const covered = buildCoveredMonths(beneficiary.contributions, monthlyPrice, beneficiary.createdAt);
        const earliest = findEarliestUncoveredMonth(covered, beneficiary.createdAt);
        if (earliest) {
          boundMonth = earliest.month;
          boundYear = earliest.year;
        }
      }
    }

    const hasExplicitReference = dto.monthReference !== undefined || dto.yearReference !== undefined;
    let refMonth: number = dto.monthReference ?? boundMonth;
    let refYear: number = dto.yearReference ?? boundYear;

    // Un mois antérieur à la création du compte est ramené au mois de création (le versement reste entier),
    // sauf rattrapage facultatif demandé explicitement.
    let coversPriorMonths = false;
    if (
      startMonth &&
      (purpose === ContributionPurpose.REGULAR_QUOTA || purpose === ContributionPurpose.LATE_QUOTA)
    ) {
      if (dto.coversPriorMonths === true) {
        const rule = await readPriorMonthsSettings(this.prisma, me.associationId);
        const refusal = priorMonthsRefusal(rule, { month: refMonth, year: refYear }, startMonth);
        if (refusal) throw new BadRequestException(refusal);
      }
      const anchored = anchorReference({ month: refMonth, year: refYear }, startMonth, dto.coversPriorMonths === true);
      refMonth = anchored.month;
      refYear = anchored.year;
      coversPriorMonths = anchored.coversPriorMonths;
    }

    if (
      (purpose === ContributionPurpose.REGULAR_QUOTA || purpose === ContributionPurpose.LATE_QUOTA) &&
      hasExplicitReference
    ) {
      const chosenKey = refYear * 12 + refMonth;
      const maxKey = boundYear * 12 + boundMonth;
      if (chosenKey > maxKey) {
        throw new BadRequestException(
          `Le mois de référence choisi (${refMonth}/${refYear}) est postérieur au plus ancien mois non couvert (${boundMonth}/${boundYear}). Choisissez ce mois ou un mois antérieur.`,
        );
      }
    }

    if (purpose === ContributionPurpose.MEMBERSHIP_CARD && cardPrice > 0) {
      if (totalAmount < cardPrice) {
        throw new BadRequestException(
          `Le montant minimum pour la carte membre est ${cardPrice} ${resolvedCurrency}.`,
        );
      }
    }

    const autoReference = `TR-${new Date()
      .toISOString()
      .slice(0, 10)
      .replace(/-/g, '')}-${Math.random()
      .toString(36)
      .substring(2, 6)
      .toUpperCase()}`;

    const baseData = {
      associationId: me.associationId,
      antennaId: finalAntennaId,
      memberUserId: finalMemberId,
      submitterUserId: submitterId,
      currency: resolvedCurrency as CurrencyCode,
      paymentMethod: (dto.method as PaymentMethod) || PaymentMethod.OTHER,
      externalReference: autoReference,
      contributionDate: dto.depositedAt ? new Date(dto.depositedAt) : new Date(),
      memberComment: dto.note ?? null,
      proofFileId: dto.receiptFileAssetId ?? null,
      status: ContributionStatus.PENDING_VALIDATION,
      purpose,
    };

    const contributionsToCreate: Prisma.ContributionUncheckedCreateInput[] = [];

    if (purpose === ContributionPurpose.MEMBERSHIP_CARD && cardPrice > 0) {
      contributionsToCreate.push({
        ...baseData,
        amount: new Prisma.Decimal(cardPrice),
        monthReference: null,
        yearReference: null,
      });
      const excess = totalAmount - cardPrice;
      if (excess > 0 && monthlyPrice > 0) {
        contributionsToCreate.push({
          ...baseData,
          purpose: ContributionPurpose.REGULAR_QUOTA,
          amount: new Prisma.Decimal(excess),
          monthReference: boundMonth,
          yearReference: boundYear,
          memberComment: '[Anticipation depuis excédent carte]',
        });
      }
    } else if (
      (purpose === ContributionPurpose.REGULAR_QUOTA ||
        purpose === ContributionPurpose.LATE_QUOTA) &&
      monthlyPrice > 0 &&
      totalAmount >= monthlyPrice
    ) {
      contributionsToCreate.push({
        ...baseData,
        amount: new Prisma.Decimal(totalAmount),
        monthReference: refMonth,
        yearReference: refYear,
        coversPriorMonths,
      });
    } else {
      contributionsToCreate.push({
        ...baseData,
        amount: new Prisma.Decimal(totalAmount),
        coversPriorMonths,
        monthReference:
          purpose === ContributionPurpose.REGULAR_QUOTA || purpose === ContributionPurpose.LATE_QUOTA
            ? refMonth
            : (dto.monthReference ?? null),
        yearReference:
          purpose === ContributionPurpose.REGULAR_QUOTA || purpose === ContributionPurpose.LATE_QUOTA
            ? refYear
            : (dto.yearReference ?? null),
      });
    }

    const created = await this.prisma.$transaction(
      contributionsToCreate.map((data) =>
        this.prisma.contribution.create({ data }),
      ),
    );

    const targetName = submitterId
      ? 'un membre tiers'
      : `${me.firstName} ${me.lastName}`;
    await this.notifications.notifyAntennaAdminsWithPush(
      finalAntennaId,
      me.associationId,
      `Un nouveau versement de ${dto.amount} ${resolvedCurrency} a été déclaré pour ${targetName}.`,
      NotificationType.CONTRIBUTION_SUBMITTED,
      { contributionId: created[0].id },
      '💰 Nouveau dépôt soumis',
    );

    return memberMapper.contribution(created[0]);
  }

  // ─── listMyContributions ──────────────────────────────────────────────────

  async listMyContributions(
    userId: string,
    query: MemberContributionsQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    const me = await this.getMeOrThrow(userId);

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;

    const where: Prisma.ContributionWhereInput = {
      associationId: me.associationId,
      OR: [{ memberUserId: userId }, { submitterUserId: userId }],
      ...(query.status ? { status: query.status as ContributionStatus } : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.contribution.count({ where }),
      this.prisma.contribution.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          submitter: { select: { firstName: true, lastName: true } },
          member: { select: { firstName: true, lastName: true } },
        },
      }),
    ]);

    return {
      items: items.map((c) => memberMapper.contribution(c)),
      total,
      page,
      pageSize,
    };
  }

  // ─── updateMyContribution ─────────────────────────────────────────────────

  async updateMyContribution(
    userId: string,
    contributionId: string,
    newAmount: number,
  ) {
    const me = await this.getMeOrThrow(userId);

    const contribution = await this.prisma.contribution.findFirst({
      where: {
        id: contributionId,
        associationId: me.associationId,
        OR: [{ memberUserId: userId }, { submitterUserId: userId }],
      },
    });

    if (!contribution) throw new NotFoundException('Contribution introuvable.');

    if (contribution.status !== ContributionStatus.PENDING_VALIDATION) {
      throw new BadRequestException(
        'Seules les contributions en attente de validation peuvent être modifiées.',
      );
    }

    if (typeof newAmount !== 'number' || !Number.isFinite(newAmount) || newAmount <= 0) {
      throw new BadRequestException('Le montant doit être supérieur à 0.');
    }
    if (newAmount >= 1e12) {
      throw new BadRequestException('Montant trop élevé.');
    }

    // Mise à jour conditionnée au statut (atomique) : si l'admin vient de la
    // valider, on n'écrase pas un montant déjà reporté dans le ledger.
    const claimed = await this.prisma.contribution.updateMany({
      where: {
        id: contributionId,
        associationId: me.associationId,
        status: ContributionStatus.PENDING_VALIDATION,
        OR: [{ memberUserId: userId }, { submitterUserId: userId }],
      },
      data: { amount: new Prisma.Decimal(newAmount.toFixed(2)) },
    });
    if (claimed.count !== 1) {
      throw new ConflictException(
        'Cette contribution vient d\'être traitée : elle ne peut plus être modifiée.',
      );
    }

    return this.prisma.contribution.findUniqueOrThrow({ where: { id: contributionId } });
  }

  // ─── deleteMyContribution ─────────────────────────────────────────────────

  async deleteMyContribution(userId: string, contributionId: string) {
    const me = await this.getMeOrThrow(userId);

    const contribution = await this.prisma.contribution.findFirst({
      where: {
        id: contributionId,
        associationId: me.associationId,
        OR: [{ memberUserId: userId }, { submitterUserId: userId }],
      },
    });

    if (!contribution) throw new NotFoundException('Contribution introuvable.');

    if (contribution.status !== ContributionStatus.PENDING_VALIDATION) {
      throw new BadRequestException(
        'Seules les contributions en attente de validation peuvent être supprimées.',
      );
    }

    const removed = await this.prisma.contribution.deleteMany({
      where: {
        id: contributionId,
        associationId: me.associationId,
        status: ContributionStatus.PENDING_VALIDATION,
        OR: [{ memberUserId: userId }, { submitterUserId: userId }],
      },
    });
    if (removed.count !== 1) {
      throw new ConflictException(
        'Cette contribution vient d\'être traitée : elle ne peut plus être supprimée.',
      );
    }
    return { success: true };
  }

  // ─── getAssociationBalanceSummary ─────────────────────────────────────────

  async getAssociationBalanceSummary(userId: string) {
    const me = await this.getMeOrThrow(userId);

    const [association, contribByCurrency, expenseRows, balances, lastContribution, lastLedger] =
      await Promise.all([
        this.prisma.association.findUnique({
          where: { id: me.associationId },
          select: { id: true, name: true, defaultCurrency: true },
        }),
        this.prisma.contribution.groupBy({
          by: ['currency'],
          where: { associationId: me.associationId, status: ContributionStatus.VALIDATED },
          _sum: { amount: true },
        }),
        this.prisma.ledgerEntry.groupBy({
          by: ['currency'],
          where: {
            associationId: me.associationId,
            type: {
              in: [
                LedgerEntryType.ANTENNA_EXPENSE_OUT,
                LedgerEntryType.PROJECT_EXPENSE_OUT,
                LedgerEntryType.OPERATING_EXPENSE_OUT,
              ],
            },
          },
          _sum: { amount: true },
        }),
        this.ledger.getBalances(me.associationId),
        this.prisma.contribution.aggregate({
          where: { associationId: me.associationId, status: ContributionStatus.VALIDATED },
          _max: { validatedAt: true },
        }),
        this.prisma.ledgerEntry.aggregate({
          where: { associationId: me.associationId },
          _max: { updatedAt: true },
        }),
      ]);

    const defaultCurrency = association?.defaultCurrency ?? 'EUR';

    // Une ligne par devise réellement utilisée : jamais de mélange entre devises.
    const map = new Map<string, { currency: string; contributions: number; expenses: number; balance: number }>();
    const row = (cur: string) => {
      let r = map.get(cur);
      if (!r) {
        r = { currency: cur, contributions: 0, expenses: 0, balance: 0 };
        map.set(cur, r);
      }
      return r;
    };
    for (const c of contribByCurrency) row(c.currency).contributions = Number(c._sum.amount ?? 0);
    for (const e of expenseRows) row(e.currency).expenses = Number(e._sum.amount ?? 0);
    for (const [cur, amount] of Object.entries(balances.totalByCurrency)) row(cur).balance = amount;

    const currencies = [...map.values()].sort((a, b) => {
      if (a.currency === defaultCurrency) return -1;
      if (b.currency === defaultCurrency) return 1;
      return b.contributions - a.contributions;
    });

    const primary = currencies.find((c) => c.currency === defaultCurrency) ?? currencies[0];

    const dates = [lastContribution._max.validatedAt, lastLedger._max.updatedAt]
      .filter((d): d is Date => !!d)
      .map((d) => d.getTime());

    return {
      associationId: me.associationId,
      associationName: association?.name ?? 'Association',
      // Champs historiques (rétrocompatibles) : devise principale uniquement.
      totalValidatedContributionsAmount: primary?.contributions ?? 0,
      currency: primary?.currency ?? defaultCurrency,
      lastUpdatedAt: dates.length ? new Date(Math.max(...dates)).toISOString() : null,
      // Nouveau : détail par devise.
      currencies,
    };
  }

  // ─── getPricing ───────────────────────────────────────────────────────────

  async getPricing(userId: string) {
    const me = await this.getMeOrThrow(userId);
    return this.getPricingMap(me.associationId);
  }

  // ─── listLateMembers (visible aux membres) ────────────────────────────────
  // Seuil 3 mois inchangé — c'est la vue "communautaire" volontairement
  // moins précoce que celle des admins (cf. admin.service.ts, seuil 1 mois).
  //
  // 🔥 RÉÉCRIT (v2.0) : même logique de récupération que
  // admin.service.ts::listLateMembers() — interroge User (status ACTIVE)
  // avec `memberships: { some: { antennaId: me.antennaId } }`, sans exiger
  // isPrimary=true ni status='APPROVED' sur cette ligne Membership. Un
  // membre de la même antenne dont l'adhésion est encore PENDING doit
  // continuer à apparaître comme potentiellement en retard — seules les
  // cotisations elles-mêmes VALIDÉES comptent pour "couvrir" un mois
  // (buildCoveredMonths ne prend que ContributionStatus.VALIDATED) ; une
  // cotisation encore PENDING_VALIDATION ne fait donc jamais sortir
  // quelqu'un de la liste des retardataires tant qu'un admin ne l'a pas
  // validée.

  async listLateMembers(
    userId: string,
    query: LateMembersQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    const me = await this.getMeOrThrow(userId);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const thresholdMonths = 3;

    // Un membre sans antenne détectée n'a personne à comparer — repli sûr
    // sur une liste vide plutôt que de retomber accidentellement sur
    // l'ensemble de l'association.
    if (!me.antennaId) {
      return { items: [], total: 0, page, pageSize };
    }

    const [users, allPricingLate] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          associationId: me.associationId,
          role: 'MEMBER',
          status: 'ACTIVE',
          memberships: { some: { antennaId: me.antennaId } },
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          createdAt: true,
          contributions: {
            where: {
              associationId: me.associationId,
              status: ContributionStatus.VALIDATED,
              purpose: {
                in: [
                  ContributionPurpose.REGULAR_QUOTA,
                  ContributionPurpose.LATE_QUOTA,
                ],
              },
            },
            select: {
              monthReference: true,
              yearReference: true,
              coversPriorMonths: true,
              validatedAt: true,
              createdAt: true,
              amount: true,
            },
          },
          memberships: {
            where: { antennaId: me.antennaId },
            take: 1,
            select: { antenna: { select: { name: true, defaultCurrency: true } } },
          },
        },
      }),
      this.getPricingMap(me.associationId),
    ]);

    const allLate = users
      .map((u) => {
        const antenna = u.memberships[0]?.antenna;
        const antCurrency = antenna?.defaultCurrency ?? 'EUR';
        const mPrice =
          Number(allPricingLate[antCurrency]?.monthlyQuota) ||
          Number(allPricingLate['EUR']?.monthlyQuota)        ||
          0;
        const covered = buildCoveredMonths(u.contributions, mPrice, u.createdAt);
        return {
          id: u.id,
          firstName: u.firstName,
          lastName: u.lastName,
          antennaName: antenna?.name ?? null,
          currency: antCurrency,
          lateMonths: computeLateMonths(covered, u.createdAt),
        };
      })
      .filter((item) => item.lateMonths >= thresholdMonths)
      .sort((a, b) => b.lateMonths - a.lateMonths);

    const total = allLate.length;
    const items = allLate.slice((page - 1) * pageSize, page * pageSize);

    return { items, total, page, pageSize };
  }

  // ─── listProjectsForMembers ───────────────────────────────────────────────

  async listProjectsForMembers(
    userId: string,
    query: MemberProjectsQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    const me = await this.getMeOrThrow(userId);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;

    const projectSearchOr: Prisma.ProjectWhereInput[] = query.q
      ? [
          { title: { contains: query.q, mode: Prisma.QueryMode.insensitive } },
          { description: { contains: query.q, mode: Prisma.QueryMode.insensitive } },
          { summary: { contains: query.q, mode: Prisma.QueryMode.insensitive } },
          { locationText: { contains: query.q, mode: Prisma.QueryMode.insensitive } },
          { promoterName: { contains: query.q, mode: Prisma.QueryMode.insensitive } },
        ]
      : [];

    const where: Prisma.ProjectWhereInput = {
      associationId: me.associationId,
      isPublicToMembers: true,
      ...(query.status ? { status: query.status as ProjectStatus } : {}),
      ...(projectSearchOr.length > 0 ? { OR: projectSearchOr } : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.project.count({ where }),
      this.prisma.project.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          coverImageFile: {
            select: {
              id: true,
              url: true,
              originalFilename: true,
              mimeType: true,
              sizeBytes: true,
            },
          },
          attachments: {
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
            include: {
              file: {
                select: {
                  id: true,
                  url: true,
                  originalFilename: true,
                  mimeType: true,
                  sizeBytes: true,
                },
              },
            },
          },
        },
      }),
    ]);

    return {
      items: items.map(memberMapper.project),
      total,
      page,
      pageSize,
    };
  }

  // ─── createProjectProposal ────────────────────────────────────────────────

  async createProjectProposal(
    userId: string,
    dto: CreateProjectProposalDto & { attachmentFileAssetId?: string },
  ) {
    const me = await this.getMeOrThrow(userId);
    this.ensureMemberActiveEnough(me.status);

    const initialStatus =
      (dto as any).status === 'DRAFT'
        ? ProposalStatus.DRAFT
        : ProposalStatus.SUBMITTED;

    // La pièce jointe doit appartenir à l'association du membre.
    if (dto.attachmentFileAssetId) {
      const asset = await this.prisma.fileAsset.findFirst({
        where: { id: dto.attachmentFileAssetId, associationId: me.associationId },
        select: { id: true },
      });
      if (!asset) {
        throw new BadRequestException('Pièce jointe introuvable.');
      }
    }

    const created = await this.prisma.projectProposal.create({
      data: {
        associationId: me.associationId,
        antennaId: me.antennaId,
        authorUserId: me.id,
        title: dto.title.trim(),
        description: dto.description.trim(),
        estimatedBudget: dto.expectedBudget
          ? new Prisma.Decimal(dto.expectedBudget)
          : null,
        currency: dto.currency || CurrencyCode.EUR,
        status: initialStatus,
        ...(dto.attachmentFileAssetId
          ? {
              attachments: {
                create: { fileId: dto.attachmentFileAssetId },
              },
            }
          : {}),
      },
    });

    if (me.antennaId && initialStatus === ProposalStatus.SUBMITTED) {
      await this.notifications.notifyAntennaAdminsWithPush(
        me.antennaId,
        me.associationId,
        `Une nouvelle proposition de projet "${dto.title.trim()}" a été soumise par ${me.firstName} ${me.lastName}.`,
        NotificationType.PROJECT_PROPOSAL_SUBMITTED,
        { proposalId: created.id },
        '💡 Nouvelle proposition de projet',
      );
    }

    return memberMapper.projectProposal(created);
  }

  // ─── listMyProjectProposals ───────────────────────────────────────────────

  async listMyProjectProposals(
    userId: string,
    query: MemberProjectProposalsQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    const me = await this.getMeOrThrow(userId);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;

    const where: Prisma.ProjectProposalWhereInput = {
      associationId: me.associationId,
      authorUserId: me.id,
      ...(query.status ? { status: query.status as ProposalStatus } : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.projectProposal.count({ where }),
      this.prisma.projectProposal.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          attachments: {
            include: {
              file: {
                select: {
                  id: true,
                  url: true,
                  mimeType: true,
                  sizeBytes: true,
                  originalFilename: true,
                },
              },
            },
          },
        },
      }),
    ]);

    return {
      items: items.map((p) => ({
        ...memberMapper.projectProposal(p),
        estimatedBudget: p.estimatedBudget ? Number(p.estimatedBudget) : null,
        currency: p.currency,
      })),
      total,
      page,
      pageSize,
    };
  }

  // ─── updateProjectProposal ────────────────────────────────────────────────

  async updateProjectProposal(
    userId: string,
    proposalId: string,
    dto: Partial<CreateProjectProposalDto> & {
      attachmentFileAssetId?: string | null;
      status?: string;
    },
  ) {
    const me = await this.getMeOrThrow(userId);

    const proposal = await this.prisma.projectProposal.findUnique({
      where: { id: proposalId },
    });

    if (!proposal || proposal.authorUserId !== me.id) {
      throw new NotFoundException('Proposition introuvable.');
    }

    if (
      proposal.status !== ProposalStatus.DRAFT &&
      proposal.status !== ProposalStatus.SUBMITTED &&
      proposal.status !== ProposalStatus.UNDER_REVIEW
    ) {
      throw new BadRequestException(
        'Cette proposition ne peut plus être modifiée.',
      );
    }

    // La pièce jointe doit appartenir à l'association du membre.
    if (dto.attachmentFileAssetId) {
      const asset = await this.prisma.fileAsset.findFirst({
        where: { id: dto.attachmentFileAssetId, associationId: me.associationId },
        select: { id: true },
      });
      if (!asset) {
        throw new BadRequestException('Pièce jointe introuvable.');
      }
    }

    const isSubmitting =
      dto.status === 'SUBMITTED' && proposal.status === ProposalStatus.DRAFT;

    let newStatus: ProposalStatus | undefined;
    if (dto.status === 'DRAFT') newStatus = ProposalStatus.DRAFT;
    else if (dto.status === 'SUBMITTED') newStatus = ProposalStatus.SUBMITTED;

    const updated = await this.prisma.projectProposal.update({
      where: { id: proposalId },
      data: {
        ...(dto.title ? { title: dto.title.trim() } : {}),
        ...(dto.description ? { description: dto.description.trim() } : {}),
        ...(dto.expectedBudget !== undefined
          ? {
              estimatedBudget: dto.expectedBudget
                ? new Prisma.Decimal(dto.expectedBudget)
                : null,
            }
          : {}),
        ...(dto.currency ? { currency: dto.currency as CurrencyCode } : {}),
        ...(newStatus !== undefined ? { status: newStatus } : {}),
        ...(dto.attachmentFileAssetId !== undefined
          ? {
              attachments: dto.attachmentFileAssetId
                ? {
                    deleteMany: {},
                    create: { fileId: dto.attachmentFileAssetId },
                  }
                : { deleteMany: {} },
            }
          : {}),
      },
    });

    if (isSubmitting && me.antennaId) {
      await this.notifications.notifyAntennaAdminsWithPush(
        me.antennaId,
        me.associationId,
        `Une proposition de projet "${updated.title}" a été soumise par ${me.firstName} ${me.lastName}.`,
        NotificationType.PROJECT_PROPOSAL_SUBMITTED,
        { proposalId: updated.id },
        '💡 Nouvelle proposition de projet',
      );
    }

    return memberMapper.projectProposal(updated);
  }

  // ─── deleteProjectProposal ────────────────────────────────────────────────

  async deleteProjectProposal(userId: string, proposalId: string) {
    const me = await this.getMeOrThrow(userId);

    const proposal = await this.prisma.projectProposal.findUnique({
      where: { id: proposalId },
    });

    if (!proposal || proposal.authorUserId !== me.id) {
      throw new NotFoundException('Proposition introuvable.');
    }

    if (
      proposal.status !== ProposalStatus.DRAFT &&
      proposal.status !== ProposalStatus.SUBMITTED &&
      proposal.status !== ProposalStatus.UNDER_REVIEW
    ) {
      throw new BadRequestException(
        'Cette proposition ne peut plus être supprimée.',
      );
    }

    await this.prisma.projectProposal.delete({ where: { id: proposalId } });
    return { success: true };
  }

  // ─── listDocuments ────────────────────────────────────────────────────────

  async listDocuments(
    userId: string,
    query: MemberDocumentsQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    const me = await this.getMeOrThrow(userId);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;

    const visibilityOr: Prisma.DocumentWhereInput[] = [
      { visibility: { in: ['ALL', 'MEMBER'] } },
    ];

    if (me.antennaId) {
      visibilityOr.push({
        antennaId: me.antennaId,
        visibility: { in: ['ALL', 'MEMBER', 'ANTENNA'] },
      });
    }

    const andFilters: Prisma.DocumentWhereInput[] = [
      { associationId: me.associationId },
      { publishedAt: { not: null } },
      { OR: visibilityOr },
    ];

    if (query.q) {
      andFilters.push({
        OR: [
          { title: { contains: query.q, mode: Prisma.QueryMode.insensitive } },
          { description: { contains: query.q, mode: Prisma.QueryMode.insensitive } },
        ],
      });
    }

    const where: Prisma.DocumentWhereInput = { AND: andFilters };

    const [total, items] = await Promise.all([
      this.prisma.document.count({ where }),
      this.prisma.document.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          file: {
            select: {
              id: true,
              storageKey: true,
              url: true,
              mimeType: true,
              sizeBytes: true,
              originalFilename: true,
            },
          },
        },
      }),
    ]);

    return {
      items: items.map(memberMapper.documentItem),
      total,
      page,
      pageSize,
    };
  }

  // ─── listContents ─────────────────────────────────────────────────────────

  async listContents(
    userId: string,
    query: MemberContentsQueryDto,
  ): Promise<PaginatedResponseDto<any>> {
    const me = await this.getMeOrThrow(userId);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;

    const contentSearchOr: Prisma.NewsPostWhereInput[] = query.q
      ? [
          { title: { contains: query.q, mode: Prisma.QueryMode.insensitive } },
          { content: { contains: query.q, mode: Prisma.QueryMode.insensitive } },
        ]
      : [];

    const where: Prisma.NewsPostWhereInput = {
      associationId: me.associationId,
      status: PostStatus.PUBLISHED,
      ...(contentSearchOr.length > 0 ? { OR: contentSearchOr } : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.newsPost.count({ where }),
      this.prisma.newsPost.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { coverImageFile: true },
      }),
    ]);

    return {
      items: items.map((c) => {
        const mapped = memberMapper.contentPost({ ...c, body: c.content });
        return {
          ...mapped,
          coverImageFile: c.coverImageFile ? { url: c.coverImageFile.url } : null,
        };
      }),
      total,
      page,
      pageSize,
    };
  }
}