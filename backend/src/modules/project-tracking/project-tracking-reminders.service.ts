// backend/src/modules/project-tracking/project-tracking-reminders.service.ts
//
// v1.0 — 🆕 NOUVEAU : rappels des relevés de suivi EN RETARD (notification in-app + push + e-mail).
//   QUI : le membre qui a créé la fiche (c'est lui qui saisit les relevés). Option `notifyAdmins` : les
//         admins d'antenne reçoivent aussi une synthèse pour leurs antennes (affectations actives).
//   QUAND : un cron quotidien (08:00 UTC) + route GET /jobs/run-follow-up-reminders pour un cron externe.
//         La fréquence réelle par personne est `intervalDays` (défaut 7) : une ligne de journal
//         (FollowUpReminderLog, unique par suivi + destinataire + période) garantit qu'un même
//         destinataire n'est relancé qu'une fois par période, même si le cron interne ET externe tournent.
//   RÉGLAGES (dynamiques, par association — AssociationSetting clé `projectTracking.reminders`) :
//         { "enabled": true, "intervalDays": 7, "dueSoonDays": 7, "email": true, "push": true,
//           "notifyAdmins": false }
//         Coupe-circuit global : FOLLOW_UP_REMINDERS_ENABLED=false. Cron interne : SCHEDULER_ENABLED.
//   SÛRETÉ : seules les fiches ACTIVES d'un suivi actif sont comptées ; destinataires = comptes ACTIVE
//         de l'association ; e-mail respecté selon les préférences de notification de l'utilisateur ;
//         un échec d'envoi sur un destinataire n'arrête jamais le job (et ne consomme pas la période
//         si AUCUN canal n'a abouti, pour retenter au prochain passage).
//
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { FollowUpRecordStatus, NotificationType, UserStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CommunicationAssociationBranding,
  CommunicationsMailerService,
} from '../communications/communications-mailer.service';

const DAY_MS = 24 * 60 * 60 * 1000;
export const REMINDER_SETTING_KEY = 'projectTracking.reminders';

export interface ReminderPolicy {
  enabled: boolean;
  intervalDays: number;
  dueSoonDays: number;
  email: boolean;
  push: boolean;
  notifyAdmins: boolean;
}

export const DEFAULT_REMINDER_POLICY: ReminderPolicy = {
  enabled: true,
  intervalDays: 7,
  dueSoonDays: 7,
  email: true,
  push: true,
  notifyAdmins: false,
};

/** Lit un réglage JSON brut en politique valide (valeurs hors bornes ⇒ valeur par défaut). Pur, testable. */
export function parseReminderPolicy(raw: unknown): ReminderPolicy {
  const p: ReminderPolicy = { ...DEFAULT_REMINDER_POLICY };
  if (!raw || typeof raw !== 'object') return p;
  const o = raw as Record<string, unknown>;
  if (typeof o.enabled === 'boolean') p.enabled = o.enabled;
  if (typeof o.email === 'boolean') p.email = o.email;
  if (typeof o.push === 'boolean') p.push = o.push;
  if (typeof o.notifyAdmins === 'boolean') p.notifyAdmins = o.notifyAdmins;
  const interval = Number(o.intervalDays);
  if (o.intervalDays !== undefined && Number.isInteger(interval) && interval >= 1 && interval <= 90) p.intervalDays = interval;
  const soon = Number(o.dueSoonDays);
  if (o.dueSoonDays !== undefined && Number.isInteger(soon) && soon >= 0 && soon <= 60) p.dueSoonDays = soon;
  return p;
}

/** Identifiant de la période courante : un même (suivi, destinataire, période) n'est relancé qu'une fois. */
export function reminderPeriodKey(now: Date, intervalDays: number): string {
  return `P${intervalDays}-${Math.floor(now.getTime() / DAY_MS / intervalDays)}`;
}

export interface ReminderRunResult {
  skipped?: boolean;
  reason?: string;
  associations: number;
  followUps: number;
  remindersSent: number;
  alreadySent: number;
  failures: number;
}

@Injectable()
export class ProjectTrackingRemindersService {
  private readonly logger = new Logger(ProjectTrackingRemindersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly mailer: CommunicationsMailerService,
  ) {}

  private globallyEnabled(): boolean {
    return String(process.env.FOLLOW_UP_REMINDERS_ENABLED ?? 'true').toLowerCase() !== 'false';
  }

  /** Cron interne : tous les jours à 08:00 UTC (la fréquence par personne dépend de `intervalDays`). */
  @Cron('0 8 * * *')
  async cron() {
    if ((process.env.SCHEDULER_ENABLED || 'true') !== 'true') return;
    try {
      const r = await this.runReminders();
      this.logger.log(`[CRON] Rappels de relevés : ${JSON.stringify(r)}`);
    } catch (e) {
      this.logger.error(`[CRON] Rappels de relevés en échec : ${(e as Error).message}`);
    }
  }

  async runReminders(now: Date = new Date()): Promise<ReminderRunResult> {
    const result: ReminderRunResult = { associations: 0, followUps: 0, remindersSent: 0, alreadySent: 0, failures: 0 };
    if (!this.globallyEnabled()) return { ...result, skipped: true, reason: 'FOLLOW_UP_REMINDERS_ENABLED=false' };

    const followUps = await this.prisma.projectFollowUp.findMany({
      where: { isActive: true, project: { status: { notIn: ['CANCELLED', 'ARCHIVED'] } } },
      select: {
        id: true,
        associationId: true,
        name: true,
        projectId: true,
        project: { select: { title: true } },
      },
    });
    if (followUps.length === 0) return result;

    const byAssoc = new Map<string, typeof followUps>();
    for (const f of followUps) byAssoc.set(f.associationId, [...(byAssoc.get(f.associationId) ?? []), f]);

    for (const [associationId, list] of byAssoc) {
      try {
        const assoc = await this.prisma.association.findFirst({
          where: { id: associationId, isActive: true },
          select: {
            name: true,
            phone: true,
            email: true,
            websiteUrl: true,
            addressLine1: true,
            addressLine2: true,
            city: true,
            postalCode: true,
            country: true,
            logoFile: { select: { url: true } },
          },
        });
        if (!assoc) continue;

        const policy = await this.loadPolicy(associationId);
        if (!policy.enabled) continue;
        result.associations++;

        const branding: CommunicationAssociationBranding = {
          name: assoc.name,
          logoUrl: assoc.logoFile?.url ?? null,
          phone: assoc.phone,
          email: assoc.email,
          websiteUrl: assoc.websiteUrl,
          addressLine1: assoc.addressLine1,
          addressLine2: assoc.addressLine2,
          city: assoc.city,
          postalCode: assoc.postalCode,
          country: assoc.country,
        };

        for (const fu of list) {
          result.followUps++;
          await this.remindFollowUp(fu, associationId, policy, branding, now, result);
        }
      } catch (e) {
        result.failures++;
        this.logger.error(`[assoc ${associationId}] Rappels de relevés en échec : ${(e as Error).message}`);
      }
    }
    return result;
  }

  private async loadPolicy(associationId: string): Promise<ReminderPolicy> {
    try {
      const row = await this.prisma.associationSetting.findUnique({
        where: { associationId_key: { associationId, key: REMINDER_SETTING_KEY } },
        select: { value: true },
      });
      return parseReminderPolicy(row?.value);
    } catch {
      return { ...DEFAULT_REMINDER_POLICY }; // réglage illisible : valeurs par défaut
    }
  }

  private async remindFollowUp(
    fu: { id: string; name: string; projectId: string; project: { title: string } },
    associationId: string,
    policy: ReminderPolicy,
    branding: CommunicationAssociationBranding,
    now: Date,
    result: ReminderRunResult,
  ) {
    const baseWhere = { associationId, projectFollowUpId: fu.id, status: FollowUpRecordStatus.ACTIVE };
    const soonLimit = new Date(now.getTime() + policy.dueSoonDays * DAY_MS);
    const periodKey = reminderPeriodKey(now, policy.intervalDays);

    // Membres : fiches en retard / bientôt dues, par créateur de la fiche.
    const [overdueByUser, soonByUser] = await Promise.all([
      this.prisma.followUpRecord.groupBy({
        by: ['createdByUserId'],
        where: { ...baseWhere, createdByUserId: { not: null }, nextDueAt: { lt: now } },
        _count: { _all: true },
      }),
      this.prisma.followUpRecord.groupBy({
        by: ['createdByUserId'],
        where: { ...baseWhere, createdByUserId: { not: null }, nextDueAt: { gte: now, lte: soonLimit } },
        _count: { _all: true },
      }),
    ]);

    const targets = new Map<string, { overdue: number; soon: number; admin: boolean }>();
    for (const r of overdueByUser) {
      if (r.createdByUserId) targets.set(r.createdByUserId, { overdue: r._count._all, soon: 0, admin: false });
    }
    for (const r of soonByUser) {
      const t = r.createdByUserId ? targets.get(r.createdByUserId) : undefined;
      if (t) t.soon = r._count._all; // on ne relance que ceux qui ont du retard ; « bientôt » n'est qu'une info
    }

    // Admins d'antenne (option) : synthèse de leurs antennes affectées.
    if (policy.notifyAdmins) {
      const [overdueByAntenna, soonByAntenna] = await Promise.all([
        this.prisma.followUpRecord.groupBy({
          by: ['antennaId'],
          where: { ...baseWhere, nextDueAt: { lt: now } },
          _count: { _all: true },
        }),
        this.prisma.followUpRecord.groupBy({
          by: ['antennaId'],
          where: { ...baseWhere, nextDueAt: { gte: now, lte: soonLimit } },
          _count: { _all: true },
        }),
      ]);
      if (overdueByAntenna.length > 0) {
        const assignments = await this.prisma.antennaAdminAssignment.findMany({
          where: {
            isActive: true,
            antennaId: { in: overdueByAntenna.map((a) => a.antennaId) },
            antenna: { associationId },
          },
          select: { adminUserId: true, antennaId: true },
        });
        for (const a of assignments) {
          const od = overdueByAntenna.find((x) => x.antennaId === a.antennaId)?._count._all ?? 0;
          const so = soonByAntenna.find((x) => x.antennaId === a.antennaId)?._count._all ?? 0;
          const cur = targets.get(a.adminUserId);
          // un même compte à la fois créateur et admin : un seul message, rôle « admin » prioritaire
          targets.set(a.adminUserId, {
            overdue: (cur?.admin ? cur.overdue : 0) + od,
            soon: (cur?.admin ? cur.soon : 0) + so,
            admin: true,
          });
        }
      }
    }
    if (targets.size === 0) return;

    const users = await this.prisma.user.findMany({
      where: { id: { in: [...targets.keys()] }, associationId, status: UserStatus.ACTIVE, deletedAt: null },
      select: {
        id: true,
        email: true,
        firstName: true,
        notificationPrefs: { select: { emailEnabled: true } },
        preferences: { select: { emailNotifications: true } },
      },
    });

    for (const u of users) {
      const t = targets.get(u.id);
      if (!t || t.overdue <= 0) continue;

      // Réservation atomique de la période (unique) AVANT l'envoi : pas de doublon, même en parallèle.
      let logId: string;
      try {
        const log = await this.prisma.followUpReminderLog.create({
          data: {
            associationId,
            projectFollowUpId: fu.id,
            userId: u.id,
            periodKey,
            overdueCount: t.overdue,
            soonCount: t.soon,
          },
          select: { id: true },
        });
        logId = log.id;
      } catch (e: any) {
        if (e?.code === 'P2002') {
          result.alreadySent++;
          continue;
        }
        result.failures++;
        this.logger.error(`Journal de rappel impossible (${u.id}) : ${e?.message ?? e}`);
        continue;
      }

      const channels: string[] = [];
      const area = t.admin ? 'admin' : 'member';
      const url = `/${area}/project-tracking/projet/${fu.projectId}`;
      const plural = t.overdue > 1;
      const who = t.admin ? 'dans tes antennes' : 'dans tes fiches';
      const message =
        `${t.overdue} relevé${plural ? 's' : ''} en retard ${who} — « ${fu.project.title} »` +
        (t.soon > 0 ? ` (${t.soon} autre${t.soon > 1 ? 's' : ''} à faire d'ici ${policy.dueSoonDays} jours)` : '') +
        '.';

      try {
        if (policy.push) {
          await this.notifications.createForUser({
            associationId,
            userId: u.id,
            title: 'Relevés en retard',
            message,
            type: NotificationType.SYSTEM_ALERT,
            metadata: { kind: 'follow_up_reminder', projectId: fu.projectId, followUpId: fu.id, url },
          });
          channels.push('app');
        }
      } catch (e) {
        this.logger.warn(`Notification in-app impossible (${u.id}) : ${(e as Error).message}`);
      }

      const emailAllowed =
        policy.email &&
        !!u.email &&
        u.notificationPrefs?.emailEnabled !== false &&
        u.preferences?.emailNotifications !== false;
      if (emailAllowed) {
        try {
          const base = (process.env.FRONTEND_URL ?? '').split(',')[0]?.trim().replace(/\/+$/, '');
          const link = base ? `\n\nOuvrir le suivi : ${base}${url}` : '';
          await this.mailer.sendCampaignEmail({
            to: u.email!,
            subject: `Relevés en retard — ${fu.project.title}`,
            title: 'Relevés en retard',
            bodyText: `Bonjour ${u.firstName ?? ''},\n\n${message}\n\nPense à saisir les relevés manquants pour garder le suivi à jour.${link}`,
            association: branding,
          });
          channels.push('email');
        } catch (e) {
          this.logger.warn(`E-mail de rappel impossible (${u.id}) : ${(e as Error).message}`);
        }
      }

      if (channels.length > 0) {
        await this.prisma.followUpReminderLog
          .update({ where: { id: logId }, data: { channels: channels.join(',') } })
          .catch(() => undefined);
        result.remindersSent++;
      } else {
        // aucun canal n'a abouti (ou aucun n'est activé pour cette personne) : on libère la période
        await this.prisma.followUpReminderLog.delete({ where: { id: logId } }).catch(() => undefined);
        if (policy.push || emailAllowed) result.failures++;
      }
    }
  }
}
