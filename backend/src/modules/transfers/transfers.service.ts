//backend/src/modules/transfers/transfers.service.ts
//
// v1.2 — 🔒 AJOUTÉ (argent) : plafond de solde. Un virement ne peut plus dépasser
//   le solde DISPONIBLE de l'antenne expéditrice dans sa devise (solde du ledger
//   − virements déjà en attente − réserve minimale). Contrôlé à la création,
//   à la modification à la hausse du montant, et à la validation (le solde a pu
//   baisser entre-temps). Paramétrable sans redéploiement : AssociationSetting
//   de clé « transfers.balanceCheck » = { "enabled": true, "minReserve": 0 }
//   (par association) ; à défaut variables d'environnement
//   TRANSFER_BALANCE_CHECK (défaut true) et TRANSFER_MIN_RESERVE (défaut 0).
//   getSenderInfo() renvoie en plus balance / pendingOut / availableBalance /
//   balanceCheckEnabled (champs ajoutés : rétro-compatible).
//
// v1.1 — 🔥 CORRIGÉ (argent, concurrence) : validateTransfer / rejectTransfer /
//   cancelTransfer / updateTransfer lisaient le statut HORS transaction puis
//   écrivaient sans condition (`update where id`). Deux validations simultanées
//   (double clic, deux admins de l'antenne) créaient chacune leurs 2 écritures
//   de ledger : solde doublé, écritures orphelines. Valider pendant que
//   l'expéditeur annule (ou modifie le montant) donnait aussi un virement
//   incohérent. La transition est maintenant RÉSERVÉE de façon atomique
//   (`updateMany` conditionné à PENDING_VALIDATION) ; le perdant reçoit un 409
//   clair. À la validation, les montants du ledger sont relus APRÈS la
//   réservation (plus de montant périmé si l'expéditeur vient de corriger).
//   Mêmes règles que les cotisations (cf. CLAUDE.md).
//
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  LedgerEntryType,
  NotificationType,
  Prisma,
  TransferStatus,
  UserRole,
} from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { LedgerService } from '../ledger/ledger.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateTransferDto, UpdateTransferDto } from './dto/create-transfer.dto';

@Injectable()
export class TransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly ledger: LedgerService,
  ) {}

  // ── Plafond de solde ──────────────────────────────────────────────────────
  private round2(n: number): number {
    return Math.round(n * 100) / 100;
  }

  /** Politique du plafond : réglage de l'association, sinon variables d'environnement. */
  private async getBalancePolicy(associationId: string): Promise<{ enabled: boolean; minReserve: number }> {
    let enabled = String(process.env.TRANSFER_BALANCE_CHECK ?? 'true').toLowerCase() !== 'false';
    let minReserve = Number(process.env.TRANSFER_MIN_RESERVE ?? 0);
    if (!Number.isFinite(minReserve) || minReserve < 0) minReserve = 0;

    try {
      const row = await this.prisma.associationSetting.findUnique({
        where: { associationId_key: { associationId, key: 'transfers.balanceCheck' } },
        select: { value: true },
      });
      const v = row?.value as { enabled?: unknown; minReserve?: unknown } | null | undefined;
      if (v && typeof v === 'object') {
        if (typeof v.enabled === 'boolean') enabled = v.enabled;
        const r = Number(v.minReserve);
        if (v.minReserve !== undefined && Number.isFinite(r) && r >= 0) minReserve = r;
      }
    } catch {
      // réglage illisible : on garde les valeurs par défaut / environnement
    }
    return { enabled, minReserve };
  }

  /**
   * Solde d'une antenne dans une devise : solde du ledger, virements en attente
   * (déjà « réservés » à l'envoi), et disponible = solde − en attente − réserve.
   */
  private async computeAvailability(
    associationId: string,
    antennaId: string,
    currency: string,
    excludeTransferId?: string,
  ) {
    const policy = await this.getBalancePolicy(associationId);
    const balances = await this.ledger.getBalances(associationId, antennaId);
    const balance = this.round2(balances.totalByCurrency[currency] ?? 0);

    const pending = await this.prisma.antennaTransfer.aggregate({
      where: {
        associationId,
        senderAntennaId: antennaId,
        sendCurrency: currency as any,
        status: TransferStatus.PENDING_VALIDATION,
        ...(excludeTransferId ? { id: { not: excludeTransferId } } : {}),
      },
      _sum: { sendAmount: true },
    });
    const pendingOut = this.round2(Number(pending._sum.sendAmount ?? 0));

    return {
      ...policy,
      balance,
      pendingOut,
      availableBalance: this.round2(balance - pendingOut - policy.minReserve),
    };
  }

  /** Refuse (400) si le montant dépasse le solde disponible. */
  private async assertSufficientBalance(
    associationId: string,
    antennaId: string,
    currency: string,
    amount: number,
    opts: { excludeTransferId?: string; ignorePending?: boolean } = {},
  ) {
    const a = await this.computeAvailability(associationId, antennaId, currency, opts.excludeTransferId);
    if (!a.enabled) return;

    const available = opts.ignorePending ? this.round2(a.balance - a.minReserve) : a.availableBalance;
    if (this.round2(amount) > available) {
      const pendingNote =
        !opts.ignorePending && a.pendingOut > 0 ? `, dont ${a.pendingOut} ${currency} déjà engagés dans des virements en attente` : '';
      throw new BadRequestException(
        `Solde insuffisant : ${Math.max(0, available)} ${currency} disponible(s) (solde ${a.balance} ${currency}${pendingNote}), montant demandé ${this.round2(amount)} ${currency}.`,
      );
    }
  }

  // ── Contexte "j'agis en tant que CETTE antenne" (création / prérequis) ────
  // Utilisé uniquement là où une antenne unique doit être déterminée
  // (envoyer un virement, voir les destinations possibles). Si l'admin gère
  // plusieurs antennes actives et n'a pas précisé antennaId, on refuse au
  // lieu de deviner laquelle débiter.
  private async getAdminContext(adminId: string, antennaId?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: { id: true, role: true, associationId: true },
    });
    if (!user) throw new ForbiddenException('Utilisateur introuvable.');

    if (user.role === UserRole.SUPER_ADMIN) {
      if (!user.associationId) throw new ForbiddenException('Aucune association associée à ce compte.');
      const antenna = antennaId
        ? await this.prisma.antenna.findFirst({
            where: { id: antennaId, associationId: user.associationId, isActive: true },
          })
        : await this.prisma.antenna.findFirst({
            where: { associationId: user.associationId, isActive: true },
            orderBy: { name: 'asc' },
          });
      if (!antenna) throw new ForbiddenException('Antenne introuvable ou inactive.');
      return { antennaId: antenna.id, associationId: user.associationId, antenna };
    }

    const assignments = await this.prisma.antennaAdminAssignment.findMany({
      where: { adminUserId: adminId, isActive: true },
      include: { antenna: true },
    });
    if (assignments.length === 0) {
      throw new ForbiddenException("Aucune antenne active n'est associée à votre compte.");
    }

    if (antennaId) {
      const found = assignments.find((a) => a.antennaId === antennaId);
      if (!found?.antenna) throw new ForbiddenException("Vous n'administrez pas cette antenne.");
      return { antennaId: found.antennaId, associationId: found.antenna.associationId, antenna: found.antenna };
    }

    if (assignments.length > 1) {
      throw new BadRequestException(
        "Vous administrez plusieurs antennes. Précisez l'antenne expéditrice (antennaId).",
      );
    }

    const only = assignments[0];
    return { antennaId: only.antennaId, associationId: only.antenna.associationId, antenna: only.antenna };
  }

  // ── Ensemble des antennes gérées (historique) ───────────────────────────
  // Contrairement à getAdminContext, ne force jamais un choix : sans
  // antennaId, retourne TOUTES les antennes gérées (union) pour que
  // l'historique reste consultable même en cas d'ambiguïté.
  private async getManagedAntennaIds(adminId: string, antennaId?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: { role: true, associationId: true },
    });
    if (!user) throw new ForbiddenException('Utilisateur introuvable.');

    if (user.role === UserRole.SUPER_ADMIN) {
      if (!user.associationId) throw new ForbiddenException('Aucune association associée à ce compte.');
      if (antennaId) {
        const antenna = await this.prisma.antenna.findFirst({
          where: { id: antennaId, associationId: user.associationId, isActive: true },
        });
        if (!antenna) throw new ForbiddenException('Antenne introuvable.');
        return { associationId: user.associationId, antennaIds: [antenna.id] };
      }
      const antennas = await this.prisma.antenna.findMany({
        where: { associationId: user.associationId, isActive: true },
        select: { id: true },
      });
      return { associationId: user.associationId, antennaIds: antennas.map((a) => a.id) };
    }

    const assignments = await this.prisma.antennaAdminAssignment.findMany({
      where: { adminUserId: adminId, isActive: true },
      select: { antennaId: true, antenna: { select: { associationId: true } } },
    });
    if (assignments.length === 0) {
      throw new ForbiddenException("Aucune antenne active n'est associée à votre compte.");
    }
    const associationId = assignments[0].antenna.associationId;

    if (antennaId) {
      if (!assignments.some((a) => a.antennaId === antennaId)) {
        throw new ForbiddenException("Vous n'administrez pas cette antenne.");
      }
      return { associationId, antennaIds: [antennaId] };
    }

    return { associationId, antennaIds: assignments.map((a) => a.antennaId) };
  }

  // ── Vérif de droits sur UNE antenne précise (validation/refus/annulation) ─
  // Dérive l'antenne concernée directement du virement ciblé au lieu de
  // demander au frontend de la préciser à l'avance : élimine l'ambiguïté
  // sans aucun changement d'UI pour ces 3 actions.
  private async assertManagesAntenna(
    adminId: string,
    user: { role: UserRole; associationId: string | null },
    antennaId: string,
    transferAssociationId: string,
  ) {
    if (user.role === UserRole.SUPER_ADMIN) {
      if (user.associationId !== transferAssociationId) {
        throw new ForbiddenException('Accès refusé.');
      }
      return;
    }
    const hasRights = await this.prisma.antennaAdminAssignment.findFirst({
      where: { adminUserId: adminId, antennaId, isActive: true },
    });
    if (!hasRights) {
      throw new ForbiddenException('Vous ne gérez pas cette antenne.');
    }
  }

  // ── Antennes gérées par l'admin (pour le sélecteur d'antenne expéditrice) ─
  async listMyAntennas(adminId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: { role: true, associationId: true },
    });
    if (!user) throw new ForbiddenException('Utilisateur introuvable.');

    if (user.role === UserRole.SUPER_ADMIN) {
      if (!user.associationId) return [];
      return this.prisma.antenna.findMany({
        where: { associationId: user.associationId, isActive: true },
        select: { id: true, name: true, defaultCurrency: true, city: true },
        orderBy: { name: 'asc' },
      });
    }

    const assignments = await this.prisma.antennaAdminAssignment.findMany({
      where: { adminUserId: adminId, isActive: true },
      include: {
        antenna: { select: { id: true, name: true, defaultCurrency: true, city: true, isActive: true } },
      },
    });

    return assignments
      .filter((a) => a.antenna?.isActive)
      .map((a) => a.antenna!)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // ── Info expéditeur (pré-remplissage formulaire) ───────────────────────────
  async getSenderInfo(adminId: string, antennaId?: string) {
    const { antennaId: resolvedId, antenna } = await this.getAdminContext(adminId, antennaId);
    const a = await this.computeAvailability(antenna.associationId, resolvedId, antenna.defaultCurrency);
    return {
      antennaId: resolvedId,
      antennaName: antenna.name,
      currency: antenna.defaultCurrency,
      balance: a.balance,
      pendingOut: a.pendingOut,
      availableBalance: a.availableBalance,
      balanceCheckEnabled: a.enabled,
    };
  }

  // ── Liste des antennes de destination disponibles ─────────────────────────
  async listDestinations(adminId: string, antennaId?: string) {
    const { antennaId: resolvedId, associationId } = await this.getAdminContext(adminId, antennaId);
    return this.prisma.antenna.findMany({
      where: { associationId, isActive: true, id: { not: resolvedId } },
      select: { id: true, name: true, defaultCurrency: true, city: true, country: true },
      orderBy: { name: 'asc' },
    });
  }

  // ── Créer un virement (statut PENDING_VALIDATION) ─────────────────────────
  async createTransfer(adminId: string, dto: CreateTransferDto) {
    const { antennaId, associationId, antenna } = await this.getAdminContext(adminId, dto.senderAntennaId);

    const receiver = await this.prisma.antenna.findFirst({
      where: { id: dto.receiverAntennaId, associationId, isActive: true },
    });
    if (!receiver) throw new NotFoundException('Antenne de destination introuvable.');
    if (receiver.id === antennaId)
      throw new BadRequestException('Impossible de virer vers sa propre antenne.');

    // 🔒 Plafond de solde (devise = celle de l'antenne expéditrice)
    await this.assertSufficientBalance(associationId, antennaId, antenna.defaultCurrency, dto.sendAmount);

    const transfer = await this.prisma.antennaTransfer.create({
      data: {
        associationId,
        senderAntennaId: antennaId,
        initiatedByUserId: adminId,
        sendAmount: new Prisma.Decimal(dto.sendAmount),
        sendCurrency: antenna.defaultCurrency,
        receiverAntennaId: dto.receiverAntennaId,
        receiveAmount: new Prisma.Decimal(dto.receiveAmount),
        receiveCurrency: receiver.defaultCurrency,
        notes: dto.notes ?? null,
      },
    });

    const destAdmins = await this.prisma.antennaAdminAssignment.findMany({
      where: { antennaId: dto.receiverAntennaId, isActive: true },
      select: { adminUserId: true },
    });
    for (const a of destAdmins) {
      await this.notifications.createForUser({
        associationId,
        userId: a.adminUserId,
        message: `Virement entrant de "${antenna.name}" : ${dto.sendAmount} ${antenna.defaultCurrency} → ${dto.receiveAmount} ${receiver.defaultCurrency}. En attente de votre validation.`,
        type: NotificationType.SYSTEM_ALERT,
        title: '💸 Virement entrant',
      });
    }

    return transfer;
  }

  // ── Virements envoyés (toutes mes antennes, ou une seule si antennaId) ────
  async listSent(adminId: string, page: number, pageSize: number, antennaId?: string) {
    const { antennaIds } = await this.getManagedAntennaIds(adminId, antennaId);
    const skip = (page - 1) * pageSize;
    const where: Prisma.AntennaTransferWhereInput = { senderAntennaId: { in: antennaIds } };

    const [items, total] = await Promise.all([
      this.prisma.antennaTransfer.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          senderAntenna: { select: { name: true, city: true } },
          receiverAntenna: { select: { name: true, city: true } },
          initiatedByUser: { select: { firstName: true, lastName: true } },
        },
      }),
      this.prisma.antennaTransfer.count({ where }),
    ]);

    return { items: items.map(this.map), total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  // ── Virements reçus (toutes mes antennes, ou une seule si antennaId) ──────
  async listReceived(adminId: string, page: number, pageSize: number, status?: string, antennaId?: string) {
    const { antennaIds } = await this.getManagedAntennaIds(adminId, antennaId);
    const skip = (page - 1) * pageSize;

    const where: Prisma.AntennaTransferWhereInput = {
      receiverAntennaId: { in: antennaIds },
      ...(status ? { status: status as TransferStatus } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.antennaTransfer.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          senderAntenna: { select: { name: true, city: true } },
          receiverAntenna: { select: { name: true, city: true } },
          initiatedByUser: { select: { firstName: true, lastName: true } },
        },
      }),
      this.prisma.antennaTransfer.count({ where }),
    ]);

    return { items: items.map(this.map), total, page, pageSize, totalPages: Math.ceil(total / pageSize) };
  }

  // ── Valider un virement reçu (crée les 2 entrées ledger) ─────────────────
  async validateTransfer(transferId: string, adminId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: { role: true, associationId: true },
    });
    if (!user) throw new ForbiddenException('Utilisateur introuvable.');

    const transfer = await this.prisma.antennaTransfer.findFirst({
      where: { id: transferId, status: TransferStatus.PENDING_VALIDATION },
      include: {
        senderAntenna: { select: { name: true } },
        receiverAntenna: { select: { name: true } },
        initiatedByUser: { select: { id: true } },
      },
    });
    if (!transfer) throw new NotFoundException('Virement introuvable ou déjà traité.');

    await this.assertManagesAntenna(adminId, user, transfer.receiverAntennaId, transfer.associationId);

    // 🔒 Le solde de l'expéditeur a pu baisser depuis l'envoi : on re-vérifie
    //    (les autres virements en attente ne comptent pas ici, ils seront
    //    contrôlés à leur propre validation).
    try {
      await this.assertSufficientBalance(
        transfer.associationId,
        transfer.senderAntennaId,
        transfer.sendCurrency,
        Number(transfer.sendAmount),
        { ignorePending: true },
      );
    } catch (e) {
      if (e instanceof BadRequestException) {
        throw new ConflictException(
          `Validation impossible : l'antenne expéditrice n'a plus le solde suffisant. ${e.message}`,
        );
      }
      throw e;
    }

    await this.prisma.$transaction(async (tx) => {
      // Réservation atomique : une seule validation peut passer.
      const claimed = await tx.antennaTransfer.updateMany({
        where: { id: transferId, status: TransferStatus.PENDING_VALIDATION },
        data: {
          status: TransferStatus.VALIDATED,
          validatedByUserId: adminId,
          validatedAt: new Date(),
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException('Ce virement vient déjà d\'être traité.');
      }

      // Montants relus APRÈS la réservation (l'expéditeur a pu les corriger
      // juste avant) : le ledger reflète toujours l'état validé réel.
      const fresh = await tx.antennaTransfer.findUniqueOrThrow({ where: { id: transferId } });

      const sEntry = await tx.ledgerEntry.create({
        data: {
          associationId: fresh.associationId,
          antennaId: fresh.senderAntennaId,
          type: LedgerEntryType.TRANSFER_OUT,
          amount: fresh.sendAmount,
          currency: fresh.sendCurrency,
          title: `Virement sortant → ${transfer.receiverAntenna.name}`,
          description: fresh.notes,
          effectiveDate: new Date(),
          createdByUserId: adminId,
          referenceCode: transferId,
        },
      });

      const rEntry = await tx.ledgerEntry.create({
        data: {
          associationId: fresh.associationId,
          antennaId: fresh.receiverAntennaId,
          type: LedgerEntryType.TRANSFER_IN,
          amount: fresh.receiveAmount,
          currency: fresh.receiveCurrency,
          title: `Virement reçu ← ${transfer.senderAntenna.name}`,
          description: fresh.notes,
          effectiveDate: new Date(),
          createdByUserId: adminId,
          referenceCode: transferId,
        },
      });

      await tx.antennaTransfer.update({
        where: { id: transferId },
        data: {
          senderLedgerEntryId: sEntry.id,
          receiverLedgerEntryId: rEntry.id,
        },
      });
    });

    await this.notifications.createForUser({
      associationId: transfer.associationId,
      userId: transfer.initiatedByUser.id,
      message: `Votre virement de ${transfer.sendAmount} ${transfer.sendCurrency} vers "${transfer.receiverAntenna.name}" a été validé. Montant crédité : ${transfer.receiveAmount} ${transfer.receiveCurrency}.`,
      type: NotificationType.SYSTEM_ALERT,
      title: '✅ Virement validé',
    });

    return { success: true };
  }

  // ── Rejeter un virement reçu ──────────────────────────────────────────────
  async rejectTransfer(transferId: string, adminId: string, reason: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: { role: true, associationId: true },
    });
    if (!user) throw new ForbiddenException('Utilisateur introuvable.');

    const transfer = await this.prisma.antennaTransfer.findFirst({
      where: { id: transferId, status: TransferStatus.PENDING_VALIDATION },
      include: {
        receiverAntenna: { select: { name: true } },
        initiatedByUser: { select: { id: true } },
      },
    });
    if (!transfer) throw new NotFoundException('Virement introuvable ou déjà traité.');

    await this.assertManagesAntenna(adminId, user, transfer.receiverAntennaId, transfer.associationId);

    const claimed = await this.prisma.antennaTransfer.updateMany({
      where: { id: transferId, status: TransferStatus.PENDING_VALIDATION },
      data: {
        status: TransferStatus.REJECTED,
        rejectedByUserId: adminId,
        rejectedAt: new Date(),
        rejectionReason: reason,
      },
    });
    if (claimed.count !== 1) {
      throw new ConflictException('Ce virement vient déjà d\'être traité.');
    }

    await this.notifications.createForUser({
      associationId: transfer.associationId,
      userId: transfer.initiatedByUser.id,
      message: `Votre virement vers "${transfer.receiverAntenna.name}" a été refusé. Motif : ${reason}`,
      type: NotificationType.SYSTEM_ALERT,
      title: '❌ Virement refusé',
    });

    return { success: true };
  }

  // ── Modifier un virement envoyé (expéditeur, avant validation) ────────────
  // 🔥 NOUVEAU : permet à l'antenne expéditrice de corriger un montant saisi
  // par erreur tant que le virement n'a pas encore été validé par le
  // destinataire. Mêmes droits d'accès que cancelTransfer (assertManagesAntenna
  // sur l'antenne EXPÉDITRICE, pas la destinataire).
  async updateTransfer(transferId: string, adminId: string, dto: UpdateTransferDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: { role: true, associationId: true },
    });
    if (!user) throw new ForbiddenException('Utilisateur introuvable.');

    const transfer = await this.prisma.antennaTransfer.findFirst({
      where: { id: transferId, status: TransferStatus.PENDING_VALIDATION },
    });
    if (!transfer) throw new NotFoundException('Virement introuvable ou déjà traité.');

    await this.assertManagesAntenna(adminId, user, transfer.senderAntennaId, transfer.associationId);

    if (dto.sendAmount === undefined && dto.receiveAmount === undefined && dto.notes === undefined) {
      throw new BadRequestException('Aucune modification fournie.');
    }

    // 🔒 Plafond de solde si le montant d'envoi augmente
    if (dto.sendAmount !== undefined && dto.sendAmount > Number(transfer.sendAmount)) {
      await this.assertSufficientBalance(
        transfer.associationId,
        transfer.senderAntennaId,
        transfer.sendCurrency,
        dto.sendAmount,
        { excludeTransferId: transferId },
      );
    }

    const claimed = await this.prisma.antennaTransfer.updateMany({
      where: { id: transferId, status: TransferStatus.PENDING_VALIDATION },
      data: {
        ...(dto.sendAmount !== undefined ? { sendAmount: new Prisma.Decimal(dto.sendAmount) } : {}),
        ...(dto.receiveAmount !== undefined ? { receiveAmount: new Prisma.Decimal(dto.receiveAmount) } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      },
    });
    if (claimed.count !== 1) {
      throw new ConflictException('Ce virement vient déjà d\'être traité : il ne peut plus être modifié.');
    }

    const updated = await this.prisma.antennaTransfer.findUniqueOrThrow({
      where: { id: transferId },
      include: {
        senderAntenna: { select: { name: true, city: true } },
        receiverAntenna: { select: { name: true, city: true } },
        initiatedByUser: { select: { firstName: true, lastName: true } },
      },
    });

    return this.map(updated);
  }

  // ── Annuler un virement envoyé (expéditeur, avant validation) ─────────────
  async cancelTransfer(transferId: string, adminId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: adminId },
      select: { role: true, associationId: true },
    });
    if (!user) throw new ForbiddenException('Utilisateur introuvable.');

    const transfer = await this.prisma.antennaTransfer.findFirst({
      where: { id: transferId, status: TransferStatus.PENDING_VALIDATION },
    });
    if (!transfer) throw new NotFoundException('Virement introuvable ou déjà traité.');

    await this.assertManagesAntenna(adminId, user, transfer.senderAntennaId, transfer.associationId);

    const claimed = await this.prisma.antennaTransfer.updateMany({
      where: { id: transferId, status: TransferStatus.PENDING_VALIDATION },
      data: { status: TransferStatus.CANCELLED },
    });
    if (claimed.count !== 1) {
      throw new ConflictException('Ce virement vient déjà d\'être traité : il ne peut plus être annulé.');
    }

    return { success: true };
  }

  // ── Mapper (interne) ──────────────────────────────────────────────────────
  private map = (t: any) => ({
    id: t.id,
    status: t.status,
    sendAmount: Number(t.sendAmount),
    sendCurrency: t.sendCurrency,
    receiveAmount: Number(t.receiveAmount),
    receiveCurrency: t.receiveCurrency,
    notes: t.notes,
    rejectionReason: t.rejectionReason,
    createdAt: t.createdAt,
    validatedAt: t.validatedAt,
    senderAntenna: t.senderAntenna ?? null,
    receiverAntenna: t.receiverAntenna ?? null,
    initiatedBy: t.initiatedByUser
      ? `${t.initiatedByUser.firstName} ${t.initiatedByUser.lastName}`
      : null,
  });
}