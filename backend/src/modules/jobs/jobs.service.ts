// backend/src/modules/jobs/jobs.service.ts
// v+ — 🆕 Rattrapage facultatif des mois d'avant l'inscription (`coversPriorMonths`, cf. contribution-lateness.util.ts).
//
// v1.1 — 🔥 CORRIGÉ (fausses alertes de retard) : l'alerte hebdomadaire aux admins d'antenne signalait tout
//   membre sans versement VALIDÉ depuis 3 mois (date de validation), sans regarder la date de création du
//   compte ni les mois payés d'avance. Un inscrit récent ou un membre à jour pour toute l'année était donc
//   annoncé « en retard ». Elle utilise maintenant la règle unique (contribution-lateness.util.ts), cite
//   l'antenne et les noms, et n'est envoyée qu'une fois par semaine et par antenne.
//
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { LedgerService } from '../ledger/ledger.service';
import {
  ContributionPurpose,
  ContributionStatus,
  CurrencyCode,
  NotificationType,
  Prisma,
  ReminderKind,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { lateMonthsOf } from '../../common/utils/contribution-lateness.util';
import {
  LATE_ALERT_SETTING_KEY,
  buildLateAlertMessage,
  resolveLateAlertSettings,
  type LateAlertMember,
} from './late-alerts-policy';

// Une semaine moins une journée de marge : le cron hebdomadaire ne saute jamais une semaine.
const ALERT_WINDOW_MS = 6 * 24 * 60 * 60 * 1000;

@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly ledger: LedgerService,
  ) {}

  /**
   * Purge les tokens d'authentification expirés ou consommés (Action Globale).
   */
  async purgeExpiredAuthTokens(): Promise<{ cleaned: number }> {
    const now = new Date();

    const res = await this.prisma.authToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: now } },
          { consumedAt: { not: null } },
        ],
      },
    });

    this.logger.log(`purgeExpiredAuthTokens: supprimé ${res.count} tokens.`);
    return { cleaned: res.count };
  }

  /**
   * Recalcule les soldes et génère des snapshots.
   * 🔥 AMÉLIORATION : Peut être filtré par associationId pour l'isolation.
   */
  async generateBalanceSnapshots(associationId?: string): Promise<{ updated: number }> {
    const associations = await this.prisma.association.findMany({ 
      where: { 
        isActive: true,
        ...(associationId ? { id: associationId } : {}) 
      },
      select: { id: true } 
    });

    for (const assoc of associations) {
      const balances = await this.ledger.getBalances(assoc.id);
      
      for (const [currency, amount] of Object.entries(balances.totalByCurrency)) {
        await this.prisma.balanceSnapshot.create({
          data: {
            associationId: assoc.id,
            currency: currency as CurrencyCode,
            balanceAmount: new Prisma.Decimal(amount),
            asOf: new Date(),
            generatedBy: 'SYSTEM_JOB',
          },
        });
      }
    }

    this.logger.log(`generateBalanceSnapshots: snapshots créés pour ${associations.length} associations.`);
    return { updated: associations.length };
  }

  /**
   * Alerte hebdomadaire des admins d'antenne : membres réellement en retard de cotisation.
   * Même règle que partout ailleurs (mois de départ = création du compte, mois payés d'avance déduits).
   * Cloisonnement strict par associationId.
   */
  async checkAndNotifyLateMembers(associationId?: string): Promise<{ notificationsSent: number }> {
    const associations = await this.prisma.association.findMany({
      where: { isActive: true, ...(associationId ? { id: associationId } : {}) },
      select: { id: true },
    });

    let sent = 0;
    for (const assoc of associations) {
      try {
        sent += await this.notifyLateMembersOf(assoc.id);
      } catch (error) {
        // Une association en erreur ne doit pas priver les autres de leur alerte.
        this.logger.error(`checkAndNotifyLateMembers [${assoc.id}] : ${(error as Error).message}`);
      }
    }

    this.logger.log(`checkAndNotifyLateMembers: ${sent} alertes envoyées.`);
    return { notificationsSent: sent };
  }

  private async notifyLateMembersOf(associationId: string): Promise<number> {
    const row = await this.prisma.associationSetting.findUnique({
      where: { associationId_key: { associationId, key: LATE_ALERT_SETTING_KEY } },
      select: { value: true },
    });
    const settings = resolveLateAlertSettings(row?.value);
    if (!settings.enabled) return 0;

    const okMembership = {
      status: { notIn: ['REJECTED', 'SUSPENDED'] as Array<'REJECTED' | 'SUSPENDED'> },
      leftAt: null,
    };
    const [users, pricingRows] = await Promise.all([
      this.prisma.user.findMany({
        where: { associationId, role: UserRole.MEMBER, status: UserStatus.ACTIVE, deletedAt: null },
        select: {
          firstName: true,
          lastName: true,
          createdAt: true,
          contributions: {
            where: {
              status: ContributionStatus.VALIDATED,
              purpose: { in: [ContributionPurpose.REGULAR_QUOTA, ContributionPurpose.LATE_QUOTA] },
            },
            select: { monthReference: true, yearReference: true, coversPriorMonths: true, validatedAt: true, createdAt: true, amount: true },
          },
          memberships: {
            where: okMembership,
            orderBy: { isPrimary: 'desc' },
            take: 1,
            select: { antenna: { select: { id: true, name: true, defaultCurrency: true } } },
          },
        },
      }),
      this.prisma.pricing.findMany({ where: { associationId } }),
    ]);

    const pricing: Record<string, number> = {};
    for (const p of pricingRows) pricing[p.currency] = Number(p.monthlyQuota);

    const byAntenna = new Map<string, { name: string; members: LateAlertMember[] }>();
    for (const u of users) {
      const antenna = u.memberships[0]?.antenna;
      if (!antenna) continue;
      const price = pricing[antenna.defaultCurrency ?? 'EUR'] || pricing['EUR'] || 0;
      const lateMonths = lateMonthsOf(u.contributions, price, u.createdAt);
      if (lateMonths < settings.minLateMonths) continue;
      const group = byAntenna.get(antenna.id) ?? { name: antenna.name, members: [] };
      group.members.push({ firstName: u.firstName, lastName: u.lastName, lateMonths });
      byAntenna.set(antenna.id, group);
    }

    let sent = 0;
    for (const [antennaId, group] of byAntenna.entries()) {
      // Une seule alerte par antenne et par semaine, même si le cron interne ET un cron externe tournent.
      const recent = await this.prisma.reminderRunLog.findFirst({
        where: {
          associationId,
          antennaId,
          kind: ReminderKind.CONTRIBUTION_DELAY_3_MONTHS,
          triggeredAt: { gte: new Date(Date.now() - ALERT_WINDOW_MS) },
        },
        select: { id: true },
      });
      if (recent) continue;

      await this.notifications.notifyAntennaAdmins(
        antennaId,
        associationId,
        buildLateAlertMessage(group.name, group.members, settings.minLateMonths),
        NotificationType.REMINDER_CONTRIBUTION_DELAY,
      );

      await this.prisma.reminderRunLog.create({
        data: {
          associationId,
          antennaId,
          kind: ReminderKind.CONTRIBUTION_DELAY_3_MONTHS,
          thresholdMonths: settings.minLateMonths,
          recipientsCount: group.members.length,
          successCount: group.members.length,
        },
      });
      sent++;
    }
    return sent;
  }
}
