//backend/src/modules/contributions/contributions.service.ts
// v+ — 🆕 Rattrapage facultatif des mois d'avant l'inscription (`coversPriorMonths`, cf. contribution-lateness.util.ts).
//
// v1.4 — 🔥 CORRIGÉ (retard de cotisation) : les helpers de calcul recopiés ici vivent désormais dans
//   common/utils/contribution-lateness.util.ts (règle unique). Le mois de création du compte du bénéficiaire est
//   son mois de départ : un mois de référence antérieur est ramené à ce mois à l'enregistrement (le versement reste
//   entier) et le retard est calculé avec la même règle que partout.
//
// v1.1 — 🔥 CORRIGÉ (validateContribution / rejectContribution) : aucun contrôle
//   de statut. Une 2e validation recréait une LedgerEntry avec le même
//   contributionId (@unique) → 500 ; une cotisation CANCELLED pouvait être
//   validée/refusée ; rejeter une cotisation VALIDATED laissait son écriture de
//   ledger (solde gonflé). Transition réservée de façon atomique (updateMany
//   conditionné au statut) dans la même $transaction que le ledger ; 409 clair
//   si déjà traitée. Le rejet d'une VALIDATED supprime son écriture de ledger
//   dans la même transaction. Aligné sur admin.service.ts v1.5 (route
//   /admin/contributions/* réellement utilisée par le back-office web).
//
// v1.2 — 🔥 CORRIGÉ (cancelContribution, concurrence) : le statut PENDING était
//   lu puis la cotisation passée à CANCELLED par un `update where id` sans
//   condition. Si un admin la validait entre-temps (écriture de ledger créée),
//   le membre la repassait à CANCELLED : cotisation annulée MAIS comptée dans le
//   solde. L'annulation est maintenant réservée de façon atomique (updateMany
//   conditionné à PENDING_VALIDATION) ; 409 clair si elle vient d'être traitée.
//
// v1.3 — 🔥 CORRIGÉ (cloisonnement par antenne) : findAll() et lateMembers() acceptent désormais une LISTE
//   d'antennes (un ANTENNA_ADMIN peut en gérer plusieurs) en plus d'une seule ; liste vide = aucun résultat.
//   Appelants existants (une seule antenne ou undefined) inchangés.
//
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ContributionStatus,
  PaymentMethod,
  Prisma,
  UserRole,
  NotificationType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { antennaWhere } from '../../common/utils/antenna-scope.util';
import { AuthUser } from '../../common/types/auth-user.type';
import { CreateContributionDto } from './dto/create-contribution.dto';
import { ValidateContributionDto } from './dto/validate-contribution.dto';
import { RejectContributionDto } from './dto/reject-contribution.dto';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  clampToStartMonth,
  findEarliestUncoveredMonth,
  buildCoveredMonths,
  computeLateMonths,
  startMonthOf,
  type MonthRef,
} from '../../common/utils/contribution-lateness.util';

type CreateContributionInputCompat = CreateContributionDto & {
  method?: string;
  depositedAt?: string;
  note?: string;
  reference?: string;
  receiptFileAssetId?: string | null;
  targetMemberId?: string;
  currency?: string;
};

@Injectable()
export class ContributionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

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

  // 🔥 CORRIGÉ (08/08) : une seule ligne de cotisation pour tout le
  // versement, quel que soit le nombre de mois couverts — au lieu d'une
  // ligne par mois (jusqu'à 12+ lignes pour un an payé d'un coup, multiplié
  // par le nombre de membres). buildCoveredMonths déduit les mois réellement
  // couverts à la lecture depuis amount/monthlyPrice. Corrige aussi la perte
  // silencieuse du reliquat (ex. 6,50 € / 2 € → ancien code : 3 lignes de
  // 2 €, 0,50 € jamais enregistrés ; désormais amount = montant intégral).
  async createForMember(dto: CreateContributionDto, actor: AuthUser) {
    if (actor.role !== UserRole.MEMBER) {
      throw new ForbiddenException(
        'Seul un membre peut créer une cotisation',
      );
    }

    const incoming = dto as CreateContributionInputCompat;

    const membership = await this.prisma.membership.findFirst({
      where: {
        userId: actor.id,
        antennaId: dto.antennaId,
        associationId: actor.associationId,
        isPrimary: true,
        status: 'APPROVED',
      },
      include: {
        antenna: {
          select: {
            id: true,
            defaultCurrency: true,
          },
        },
        association: {
          select: {
            id: true,
            defaultCurrency: true,
          },
        },
      },
    });

    if (!membership) {
      throw new ForbiddenException(
        'Membre non approuvé sur cette antenne',
      );
    }

    const rawCurrency = dto.currency ?? incoming.currency;
    const resolvedCurrency =
      rawCurrency ??
      membership.antenna.defaultCurrency ??
      membership.association.defaultCurrency ??
      'EUR';

    const rawPaymentMethod =
      dto.paymentMethod ?? incoming.method;

    if (!rawPaymentMethod) {
      throw new BadRequestException(
        'Mode de paiement requis',
      );
    }

    let finalMemberId = actor.id;
    let finalAntennaId = dto.antennaId;
    let submitterId: string | null = null;

    if (
      incoming.targetMemberId &&
      incoming.targetMemberId !== actor.id
    ) {
      const target = await this.prisma.user.findFirst({
        where: {
          id: incoming.targetMemberId,
          associationId: actor.associationId,
        },
        include: {
          memberships: {
            where: { isPrimary: true, status: 'APPROVED' },
            take: 1,
          },
        },
      });

      if (target) {
        finalMemberId = target.id;
        submitterId = actor.id;

        if (target.memberships.length > 0) {
          finalAntennaId = target.memberships[0].antennaId;
        }
      }
    }

    const contributionDateInput =
      dto.contributionDate ??
      incoming.depositedAt;

    const memberCommentInput =
      dto.memberComment ??
      incoming.note;

    const externalReferenceInput =
      dto.externalReference ??
      incoming.reference;

    const proofFileIdInput =
      dto.proofFileId ??
      incoming.receiptFileAssetId ??
      undefined;

    const purpose =
      (dto.purpose as any) ?? 'REGULAR_QUOTA';

    const allPricing = await this.getPricingMap(actor.associationId);

    const localPricing =
      allPricing[resolvedCurrency] || {
        monthlyQuota: 0,
        membershipCard: 0,
      };

    const monthlyPrice =
      Number(localPricing.monthlyQuota) || 0;

    // Plus ancien mois non couvert du bénéficiaire (finalMemberId) — borne
    // et défaut de monthReference/yearReference.
    let boundMonth = new Date().getMonth() + 1;
    let boundYear = new Date().getFullYear();
    // Mois de création du compte du bénéficiaire = mois de départ (aucun versement ne commence avant).
    let startMonth: MonthRef | null = null;

    if (purpose === 'REGULAR_QUOTA' || purpose === 'LATE_QUOTA') {
      const beneficiary = await this.prisma.user.findUnique({
        where: { id: finalMemberId },
        select: {
          createdAt: true,
          contributions: {
            where: {
              status: ContributionStatus.VALIDATED,
              purpose: { in: ['REGULAR_QUOTA', 'LATE_QUOTA'] as any },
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

    const hasExplicitReference =
      dto.monthReference !== undefined || dto.yearReference !== undefined;
    let refMonth = dto.monthReference ?? boundMonth;
    let refYear = dto.yearReference ?? boundYear;

    // Un mois antérieur à la création du compte est ramené au mois de création (le versement reste entier).
    if (startMonth && (purpose === 'REGULAR_QUOTA' || purpose === 'LATE_QUOTA')) {
      const anchored = clampToStartMonth({ month: refMonth, year: refYear }, startMonth);
      refMonth = anchored.month;
      refYear = anchored.year;
    }

    if ((purpose === 'REGULAR_QUOTA' || purpose === 'LATE_QUOTA') && hasExplicitReference) {
      const chosenKey = refYear * 12 + refMonth;
      const maxKey = boundYear * 12 + boundMonth;
      if (chosenKey > maxKey) {
        throw new BadRequestException(
          `Le mois de référence choisi (${refMonth}/${refYear}) est postérieur au plus ancien mois non couvert (${boundMonth}/${boundYear}). Choisissez ce mois ou un mois antérieur.`,
        );
      }
    }

    const totalAmount = Number(dto.amount);

    const baseData: Omit<Prisma.ContributionUncheckedCreateInput, 'amount'> = {
      associationId: actor.associationId,
      antennaId: finalAntennaId,
      memberUserId: finalMemberId,
      submitterUserId: submitterId,
      currency: resolvedCurrency,
      paymentMethod:
        rawPaymentMethod as PaymentMethod,
      purpose,
      status:
        ContributionStatus.PENDING_VALIDATION,
      contributionDate: contributionDateInput
        ? new Date(contributionDateInput)
        : null,
      memberComment:
        memberCommentInput?.trim() ?? null,
      externalReference:
        externalReferenceInput?.trim() ??
        null,
      proofFileId: proofFileIdInput ?? null,
    };

    const contributionsToCreate: Prisma.ContributionUncheckedCreateInput[] = [
      {
        ...baseData,
        amount: new Prisma.Decimal(totalAmount),
        monthReference:
          purpose === 'REGULAR_QUOTA' || purpose === 'LATE_QUOTA'
            ? refMonth
            : (dto.monthReference ?? null),
        yearReference:
          purpose === 'REGULAR_QUOTA' || purpose === 'LATE_QUOTA'
            ? refYear
            : (dto.yearReference ?? null),
      },
    ];

    const createdContributions =
      await this.prisma.$transaction(
        contributionsToCreate.map((data) =>
          this.prisma.contribution.create({
            data,
          }),
        ),
      );

    const targetName = submitterId
      ? 'un membre tiers'
      : `${actor.firstName} ${actor.lastName}`;

    await this.notifications.notifyAntennaAdmins(
      finalAntennaId,
      actor.associationId,
      `Un nouveau dépôt de ${dto.amount} ${resolvedCurrency} a été soumis pour ${targetName}.`,
      NotificationType.CONTRIBUTION_SUBMITTED,
    );

    await this.audit.log({
      associationId: actor.associationId,
      antennaId: finalAntennaId,
      actorUserId: actor.id,
      action: 'SUBMIT_CONTRIBUTION' as any,
      entity: 'Contribution',
      entityId: createdContributions[0].id,
      targetUserId: finalMemberId,
      details: {
        summary: `Dépôt soumis (Total: ${dto.amount}${resolvedCurrency})`,
        currency: resolvedCurrency,
        splitCount:
          createdContributions.length,
      },
    });

    return createdContributions[0];
  }

  async validateContribution(
    id: string,
    dto: ValidateContributionDto,
    actor: AuthUser,
  ) {
    const contribution =
      await this.prisma.contribution.findFirst({
        where: {
          id,
          associationId:
            actor.associationId,
        },
      });

    if (!contribution) {
      throw new NotFoundException(
        'Cotisation introuvable',
      );
    }

    await this.assertAntennaAdminCanValidate(
      actor,
      contribution.antennaId,
    );

    if (contribution.status === ContributionStatus.VALIDATED) {
      throw new ConflictException('Cette cotisation est déjà validée');
    }
    if (contribution.status === ContributionStatus.CANCELLED) {
      throw new ConflictException(
        'Cette cotisation a été annulée : elle ne peut plus être validée',
      );
    }

    const result =
      await this.prisma.$transaction(
        async (tx) => {
          // Réservation atomique de la transition (anti double validation).
          const claimed =
            await tx.contribution.updateMany({
              where: {
                id: contribution.id,
                status: {
                  notIn: [
                    ContributionStatus.VALIDATED,
                    ContributionStatus.CANCELLED,
                  ],
                },
              },
              data: {
                status:
                  ContributionStatus.VALIDATED,
                validatedByUserId:
                  actor.id,
                validatedAt: new Date(),
                adminComment:
                  dto.adminComment?.trim(),
                validationChannel:
                  dto.validationChannel,
                rejectionReason: null,
                rejectedAt: null,
                rejectedByUserId: null,
              },
            });

          if (claimed.count === 0) {
            throw new ConflictException(
              'Cette cotisation vient d\'être traitée par un autre administrateur',
            );
          }

          const ledger =
            await tx.ledgerEntry.create({
              data: {
                associationId:
                  contribution.associationId,
                antennaId:
                  contribution.antennaId,
                contributionId:
                  contribution.id,
                type: 'CONTRIBUTION_IN',
                amount:
                  contribution.amount,
                currency:
                  contribution.currency,
                title: `Cotisation validée (${contribution.purpose})`,
                createdByUserId:
                  actor.id,
              },
            });

          const updated =
            await tx.contribution.update({
              where: {
                id: contribution.id,
              },
              data: {
                ledgerEntryId:
                  ledger.id,
              },
            });

          return { updated, ledger };
        },
      );

    await this.notifications.createForUserWithPush({
      associationId: contribution.associationId,
      userId: contribution.memberUserId,
      type: NotificationType.CONTRIBUTION_VALIDATED,
      title: 'Cotisation validée',
      message: `Votre cotisation de ${contribution.amount} ${contribution.currency} a été validée avec succès.`,
      pushTitle: '✅ Cotisation validée',
      pushBody: `Votre dépôt de ${contribution.amount} ${contribution.currency} a bien été enregistré sur le compte de l'antenne.`,
    });

    return result;
  }

  async rejectContribution(
    id: string,
    dto: RejectContributionDto,
    actor: AuthUser,
  ) {
    const contribution =
      await this.prisma.contribution.findFirst({
        where: {
          id,
          associationId:
            actor.associationId,
        },
      });

    if (!contribution) {
      throw new NotFoundException(
        'Cotisation introuvable',
      );
    }

    await this.assertAntennaAdminCanValidate(
      actor,
      contribution.antennaId,
    );

    if (contribution.status === ContributionStatus.REJECTED) {
      throw new ConflictException('Cette cotisation est déjà refusée');
    }
    if (contribution.status === ContributionStatus.CANCELLED) {
      throw new ConflictException(
        'Cette cotisation a été annulée : elle ne peut plus être refusée',
      );
    }

    const wasValidated =
      contribution.status === ContributionStatus.VALIDATED;

    const updatedContribution =
      await this.prisma.$transaction(async (tx) => {
        const claimed =
          await tx.contribution.updateMany({
            where: {
              id,
              status: {
                notIn: [
                  ContributionStatus.REJECTED,
                  ContributionStatus.CANCELLED,
                ],
              },
            },
            data: {
              status:
                ContributionStatus.REJECTED,
              rejectedByUserId: actor.id,
              rejectedAt: new Date(),
              rejectionReason:
                dto.rejectionReason.trim(),
              adminComment:
                dto.adminComment?.trim(),
              validatedAt: null,
              validatedByUserId: null,
            },
          });

        if (claimed.count === 0) {
          throw new ConflictException(
            'Cette cotisation vient d\'être traitée par un autre administrateur',
          );
        }

        // Cotisation VALIDATED → on annule son écriture de ledger (même
        // transaction) pour que le solde reste égal à la somme du ledger.
        if (wasValidated) {
          await tx.ledgerEntry.deleteMany({
            where: { contributionId: id },
          });
          await tx.contribution.update({
            where: { id },
            data: { ledgerEntryId: null },
          });
        }

        return tx.contribution.findUniqueOrThrow({
          where: { id },
        });
      });

    await this.notifications.createForUserWithPush({
      associationId: contribution.associationId,
      userId: contribution.memberUserId,
      type: NotificationType.CONTRIBUTION_REJECTED,
      title: 'Cotisation refusée',
      message: `Votre dépôt de ${contribution.amount} ${contribution.currency} a été refusé. Motif : ${dto.rejectionReason.trim()}`,
      pushTitle: '❌ Cotisation refusée',
      pushBody: `Motif : ${dto.rejectionReason.trim()}`,
    });

    return updatedContribution;
  }

  async listMine(actor: AuthUser) {
    return this.prisma.contribution.findMany({
      where: {
        associationId: actor.associationId,
        OR: [
          { memberUserId: actor.id },
          { submitterUserId: actor.id }
        ]
      },
      include: {
        member: true,
        submitter: true,
        antenna: true,
      },
      orderBy: {
        submittedAt: 'desc',
      },
    });
  }

  async findAll(
    associationId: string,
    antennaId?: string | string[],
  ) {
    return this.prisma.contribution.findMany({
      where: {
        associationId,
        antennaId: antennaWhere(antennaId),
      },
      include: {
        member: true,
        submitter: true,
        antenna: true,
      },
      orderBy: {
        submittedAt: 'desc',
      },
    });
  }

  async findOne(
    id: string,
    associationId: string,
  ) {
    const contribution =
      await this.prisma.contribution.findFirst({
        where: {
          id,
          associationId,
        },
        include: {
          member: true,
          submitter: true,
          antenna: true,
          proofFile: true,
        },
      });

    if (!contribution) {
      throw new NotFoundException(
        'Cotisation introuvable',
      );
    }

    return contribution;
  }

  async cancelContribution(
    id: string,
    actor: AuthUser,
  ) {
    const contribution =
      await this.prisma.contribution.findFirst({
        where: {
          id,
          associationId:
            actor.associationId,
          memberUserId: actor.id,
        },
      });

    if (!contribution) {
      throw new NotFoundException(
        'Cotisation introuvable',
      );
    }

    if (
      contribution.status !==
      ContributionStatus.PENDING_VALIDATION
    ) {
      throw new BadRequestException(
        "Impossible d'annuler une cotisation déjà traitée",
      );
    }

    const claimed = await this.prisma.contribution.updateMany({
      where: {
        id,
        associationId: actor.associationId,
        memberUserId: actor.id,
        status: ContributionStatus.PENDING_VALIDATION,
      },
      data: {
        status: ContributionStatus.CANCELLED,
        cancelledByUserId: actor.id,
        cancelledAt: new Date(),
      },
    });

    if (claimed.count !== 1) {
      throw new ConflictException(
        'Cette cotisation vient d\'être traitée : elle ne peut plus être annulée.',
      );
    }

    return this.prisma.contribution.findUniqueOrThrow({ where: { id } });
  }

  async lateMembers(
    associationId: string,
    antennaId?: string | string[],
    thresholdMonths = 3,
  ) {
    const memberships = await this.prisma.membership.findMany({
      where: {
        associationId,
        antennaId: antennaWhere(antennaId),
        status: 'APPROVED',
        isPrimary: true,
      },
      include: {
        user: {
          include: {
            contributions: {
              where: {
                status: ContributionStatus.VALIDATED,
                purpose: { in: ['REGULAR_QUOTA', 'LATE_QUOTA'] as any },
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
        },
        antenna: true,
      },
    });

    const allPricing = await this.getPricingMap(associationId);

    return memberships
      .map((m) => {
        const currency = m.antenna?.defaultCurrency ?? 'EUR';
        const monthlyPrice =
          Number(allPricing[currency]?.monthlyQuota) ||
          Number(allPricing['EUR']?.monthlyQuota) ||
          0;
        const covered = buildCoveredMonths(m.user.contributions, monthlyPrice, m.user.createdAt);
        const lateMonths = computeLateMonths(covered, m.user.createdAt);
        return { ...m, lateMonths };
      })
      .filter((m) => m.lateMonths >= thresholdMonths);
  }

  private async assertAntennaAdminCanValidate(
    actor: AuthUser,
    antennaId: string,
  ): Promise<void> {
    if (
      actor.role ===
        UserRole.SUPER_ADMIN ||
      actor.role ===
        UserRole.SYSTEM_ADMIN
    ) {
      return;
    }

    if (
      actor.role !==
      UserRole.ANTENNA_ADMIN
    ) {
      throw new ForbiddenException(
        'Non autorisé',
      );
    }

    const assignment =
      await this.prisma.antennaAdminAssignment.findFirst(
        {
          where: {
            adminUserId: actor.id,
            antennaId,
            isActive: true,
            canValidateContributions:
              true,
          },
        },
      );

    if (!assignment) {
      throw new ForbiddenException(
        'Admin non affecté à cette antenne',
      );
    }
  }
}