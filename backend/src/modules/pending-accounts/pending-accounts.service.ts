// backend/src/modules/pending-accounts/pending-accounts.service.ts
//
// v1.0 — 🆕 NOUVEAU : e-mail aux super admins quand un compte attend sa validation depuis plus de N jours
//   (5 par défaut, réglable par association : AssociationSetting `accounts.pendingReminder`).
//   • L'attente démarre à la vérification de l'e-mail (sinon à la création du compte).
//   • Preuve d'envoi = Notification (payload.kind = PENDING_ACCOUNTS_REMINDER) écrite après acceptation SMTP :
//     un redémarrage ou un second passage le même jour ne renvoie rien.
//   • Un seul passage par jour (10:00 UTC, comme les rappels de profil) : la base n'est pas réveillée davantage.
//   COUPE-CIRCUITS : PENDING_ACCOUNT_REMINDERS_ENABLED=false ; SCHEDULER_ENABLED (cron) ; JOBS_ENABLED (route).
//
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  NotificationChannel, NotificationDeliveryStatus, NotificationType, Prisma, UserRole, UserStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PendingAccountsMailerService } from './pending-accounts-mailer.service';
import {
  REMINDER_KIND, REMINDER_SETTING_KEY, PendingAccount, PendingReminderSettings,
  buildApprovalsUrl, buildEmail, isReminderDue, normalizeSettings, overdueCutoff,
} from './pending-accounts-policy';

@Injectable()
export class PendingAccountsService {
  private readonly logger = new Logger(PendingAccountsService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: PendingAccountsMailerService,
  ) {}

  async loadSettings(associationId: string): Promise<PendingReminderSettings> {
    const row = await this.prisma.associationSetting.findUnique({
      where: { associationId_key: { associationId, key: REMINDER_SETTING_KEY } },
      select: { value: true },
    });
    return normalizeSettings(row?.value);
  }

  async getView(user: AuthUser) {
    return { settings: await this.loadSettings(user.associationId), smtpConfigured: this.mailer.isConfigured() };
  }

  /** Chiffres de la page « Validations comptes » : en attente, au-delà du délai, validés depuis le 1er du mois. */
  async getStats(user: AuthUser, now: Date = new Date()) {
    const { associationId } = user;
    const settings = await this.loadSettings(associationId);
    const waiting = { associationId, role: UserRole.MEMBER, status: UserStatus.PENDING_APPROVAL, deletedAt: null };
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [pending, overdue, approvedThisMonth] = await Promise.all([
      this.prisma.user.count({ where: waiting }),
      this.prisma.user.count({ where: { ...waiting, ...this.waitingSinceBefore(overdueCutoff(settings, now)) } }),
      this.prisma.user.count({
        where: { associationId, role: UserRole.MEMBER, deletedAt: null, approvedAt: { gte: monthStart } },
      }),
    ]);
    return { pending, overdue, approvedThisMonth, delayDays: settings.delayDays };
  }

  async saveSettings(user: AuthUser, body: unknown) {
    const settings = normalizeSettings(body, await this.loadSettings(user.associationId));
    const value = { ...settings } as Prisma.InputJsonValue;
    await this.prisma.associationSetting.upsert({
      where: { associationId_key: { associationId: user.associationId, key: REMINDER_SETTING_KEY } },
      create: { associationId: user.associationId, key: REMINDER_SETTING_KEY, value, updatedByUserId: user.id },
      update: { value, updatedByUserId: user.id },
    });
    return this.getView(user);
  }

  /** E-mail d'exemple envoyé uniquement à l'appelant : aucune trace, aucun effet sur les rappels réels. */
  async sendTest(user: AuthUser): Promise<{ sent: boolean; to?: string; reason: string | null }> {
    if (!this.mailer.isConfigured()) return { sent: false, reason: 'L’envoi d’e-mails n’est pas configuré sur le serveur.' };
    const [me, assoc, settings] = await Promise.all([
      this.prisma.user.findFirst({
        where: { id: user.id, associationId: user.associationId },
        select: { email: true, firstName: true },
      }),
      this.association(user.associationId),
      this.loadSettings(user.associationId),
    ]);
    if (!me?.email) return { sent: false, reason: 'Aucune adresse e-mail sur votre compte.' };

    const now = new Date();
    const real = await this.overdueAccounts(user.associationId, settings, now);
    const accounts = real.length
      ? real
      : [{ id: 'exemple', name: 'Exemple Membre', antenna: 'Antenne exemple', since: overdueCutoff(settings, now) }];
    const mail = buildEmail({
      associationName: assoc.name, firstName: me.firstName, accounts, delayDays: settings.delayDays,
      url: assoc.url, now, test: true,
    });
    const sent = await this.mailer.send({ to: me.email, fromName: assoc.name, ...mail });
    return { sent, to: me.email, reason: sent ? null : 'Le serveur d’e-mails a refusé le message.' };
  }

  @Cron('0 10 * * *')
  async cron() {
    if ((process.env.SCHEDULER_ENABLED || 'true') !== 'true') return;
    try {
      this.logger.log(`[CRON] Comptes en attente : ${JSON.stringify(await this.runAuto())}`);
    } catch (e) {
      this.logger.error(`[CRON] Comptes en attente en échec : ${(e as Error).message}`);
    }
  }

  async runAuto(now: Date = new Date()) {
    const result = { associations: 0, overdue: 0, sent: 0, failed: 0 };
    if (String(process.env.PENDING_ACCOUNT_REMINDERS_ENABLED ?? 'true').toLowerCase() === 'false') {
      return { ...result, skipped: 'PENDING_ACCOUNT_REMINDERS_ENABLED=false' };
    }
    if (!this.mailer.isConfigured()) return { ...result, skipped: 'SMTP non configuré' };
    if (this.running) return { ...result, skipped: 'déjà en cours' };
    this.running = true;
    try {
      const associations = await this.prisma.association.findMany({ where: { isActive: true }, select: { id: true } });
      for (const { id } of associations) {
        try {
          await this.runForAssociation(id, now, result);
        } catch (e) {
          this.logger.error(`Association ${id} : ${(e as Error).message}`);
        }
      }
      return result;
    } finally {
      this.running = false;
    }
  }

  private async runForAssociation(
    associationId: string,
    now: Date,
    result: { associations: number; overdue: number; sent: number; failed: number },
  ) {
    const settings = await this.loadSettings(associationId);
    if (!settings.enabled) return;
    const accounts = await this.overdueAccounts(associationId, settings, now);
    if (accounts.length === 0) return;
    result.associations++;
    result.overdue += accounts.length;

    const admins = await this.prisma.user.findMany({
      where: { associationId, role: UserRole.SUPER_ADMIN, status: UserStatus.ACTIVE, deletedAt: null },
      select: { id: true, email: true, firstName: true },
    });
    const assoc = await this.association(associationId);
    const ids = accounts.map((a) => a.id);

    for (const admin of admins) {
      if (!admin.email) continue;
      const rows = await this.prisma.notification.findMany({
        where: {
          associationId,
          userId: admin.id,
          type: NotificationType.SYSTEM_ALERT,
          payload: { path: ['kind'], equals: REMINDER_KIND },
          createdAt: { gte: new Date(now.getTime() - 120 * 86_400_000) },
        },
        select: { createdAt: true, payload: true },
      });
      const history = rows.map((r) => ({
        at: r.createdAt,
        accountIds: ((r.payload as { accountIds?: string[] } | null)?.accountIds ?? []),
      }));
      if (!isReminderDue(ids, history, settings, now)) continue;

      const mail = buildEmail({
        associationName: assoc.name, firstName: admin.firstName, accounts, delayDays: settings.delayDays,
        url: assoc.url, now,
      });
      if (!(await this.mailer.send({ to: admin.email, fromName: assoc.name, ...mail }))) {
        result.failed++;
        continue;
      }
      result.sent++;
      await this.prisma.notification
        .create({
          data: {
            associationId,
            userId: admin.id,
            type: NotificationType.SYSTEM_ALERT,
            title: mail.title,
            message: mail.summary,
            payload: { kind: REMINDER_KIND, accountIds: ids, url: '/super-admin/approvals' } as Prisma.InputJsonValue,
            recipients: {
              create: [
                { userId: admin.id, channel: NotificationChannel.IN_APP },
                { userId: admin.id, channel: NotificationChannel.EMAIL, deliveryStatus: NotificationDeliveryStatus.SENT, sentAt: now },
              ],
            },
          },
          select: { id: true },
        })
        .catch((e: Error) => this.logger.error(`Preuve d'envoi non écrite pour ${admin.id} : ${e.message}`));
    }
  }

  /** Mêmes comptes que la page « Validations comptes » (membres PENDING_APPROVAL), au-delà du délai. */
  private async overdueAccounts(associationId: string, settings: PendingReminderSettings, now: Date): Promise<PendingAccount[]> {
    const cutoff = overdueCutoff(settings, now);
    const users = await this.prisma.user.findMany({
      where: {
        associationId,
        role: UserRole.MEMBER,
        status: UserStatus.PENDING_APPROVAL,
        deletedAt: null,
        ...this.waitingSinceBefore(cutoff),
      },
      select: {
        id: true, firstName: true, lastName: true, createdAt: true, emailVerifiedAt: true,
        memberships: { select: { antenna: { select: { name: true } } }, take: 1 },
      },
      take: 500,
    });
    return users
      .map((u) => ({
        id: u.id,
        name: `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim() || 'Membre sans nom',
        antenna: u.memberships[0]?.antenna?.name ?? null,
        since: u.emailVerifiedAt ?? u.createdAt,
      }))
      .sort((a, b) => a.since.getTime() - b.since.getTime()); // les plus anciens d'abord
  }

  /** L'attente démarre à la vérification de l'e-mail, sinon à la création du compte. */
  private waitingSinceBefore(cutoff: Date): Prisma.UserWhereInput {
    return { OR: [{ emailVerifiedAt: { lte: cutoff } }, { emailVerifiedAt: null, createdAt: { lte: cutoff } }] };
  }

  private async association(associationId: string) {
    const a = await this.prisma.association.findUniqueOrThrow({
      where: { id: associationId },
      select: { name: true, domainName: true },
    });
    return { name: a.name, url: buildApprovalsUrl(a.domainName, process.env.FRONTEND_URL) };
  }
}
