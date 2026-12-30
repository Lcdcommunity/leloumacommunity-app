// backend/src/modules/events/event-notifications.service.ts
// 🔥 MODIFIÉ (12/2026) : connexion par téléphone : l'e-mail d'un compte est devenu facultatif.
//
// v1.1 — 🌍 LANGUES : les notifications (in-app + push) et les emails
//   « événement modifié » / « rappel » sont rédigés dans la langue du membre
//   (UserPreference.language : fr · en · pt · ff ; défaut fr). Le .ics (lieu,
//   « Lien de la réunion ») suit aussi la langue. Aucune migration.
//
// v1.0 — 🆕 NOUVEAU (fichier isolé, pour ne pas toucher à l'existant en prod) :
//   1. notifyEventUpdated() : quand l'HORAIRE ou le LIEU d'un événement déjà
//      publié change, prévient les membres (notification in-app + push + email
//      avec .ics mis à jour, ancien horaire barré, heure dans LEUR fuseau).
//      Une simple retouche de description n'envoie rien.
//   2. runDueReminders() : rappels automatiques avant l'événement (par défaut
//      24 h et 1 h), idempotents : un événement/fenêtre/horaire n'est rappelé
//      qu'UNE fois, même si le cron interne ET le cron externe tournent, ou si
//      l'horaire change (nouveau rappel pour le nouvel horaire).
//
//   Configuration (variables d'environnement, toutes facultatives) :
//     EVENT_REMINDER_ENABLED        'false' = coupe-circuit des rappels
//     EVENT_REMINDER_WINDOWS_HOURS  fenêtres en heures, défaut "24,1"
//     EVENT_REMINDER_BAND_MINUTES   rattrapage si le cron est en retard, défaut 60
//
//   Destinataires des rappels : ceux à qui la convocation a été envoyée
//   (notifications EVENT_PUBLISHED portant l'identifiant de l'événement) ;
//   pour les événements publiés AVANT cette version, on retombe sur la règle de
//   publication (invités nommés, sinon antennes ciblées, sinon association).
//   Les membres ayant répondu « Je ne viens pas » ne sont pas relancés.
//
import { Injectable, Logger } from '@nestjs/common';
import { EventStatus, NotificationType, Prisma, ReminderKind, AttendanceStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { MailService } from '../../common/services/mail.service';
import { buildEventIcs } from '../../common/utils/ics.util';
import { resolveUserTimezone } from '../../common/utils/timezone.util';
import { eventMailTexts, normalizeMailLang, type MailLang } from '../../common/i18n/event-mail-texts';
import {
  EventChanges,
  EventLike,
  dueReminderWindows,
  eventToIcsInput,
  parseReminderWindows,
  reminderLabel,
} from './event-notifications.util';

type Branding = {
  associationName: string;
  logoUrl?: string;
  associationDomain?: string;
};

type Recipient = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  country: string | null;
  timezone: string | null;
  language: MailLang; // 🌍 UserPreference.language normalisée
};

const BATCH_SIZE = 15;

@Injectable()
export class EventNotificationsService {
  private readonly logger = new Logger(EventNotificationsService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly mailService: MailService,
  ) {}

  // ------------------------------------------------------------------
  // Outils communs
  // ------------------------------------------------------------------
  private async loadBranding(associationId: string): Promise<Branding> {
    const association = await this.prisma.association.findUnique({
      where: { id: associationId },
      select: { name: true, legalName: true, domainName: true, logoFile: { select: { url: true } } },
    });
    return {
      associationName: association?.legalName || association?.name || 'votre association',
      logoUrl: association?.logoFile?.url ?? undefined,
      associationDomain: association?.domainName ?? undefined,
    };
  }

  /** Mêmes règles de ciblage que la publication (events.service.notifyEventPublished). */
  private async resolveAudienceUserIds(
    associationId: string,
    opts: { inviteAll: boolean; specificMemberIds: string[]; antennaIds: string[] },
  ): Promise<string[]> {
    const ids = new Set<string>();

    if (!opts.inviteAll && opts.specificMemberIds.length > 0) {
      opts.specificMemberIds.forEach((id) => ids.add(id));
    } else if (opts.antennaIds.length > 0) {
      const members = await this.prisma.membership.findMany({
        where: { antennaId: { in: opts.antennaIds }, status: 'APPROVED' },
        select: { userId: true },
      });
      members.forEach((m) => ids.add(m.userId));
    } else {
      const users = await this.prisma.user.findMany({
        where: { associationId, status: 'ACTIVE' },
        select: { id: true },
      });
      users.forEach((u) => ids.add(u.id));
    }
    return Array.from(ids);
  }

  /** Utilisateurs réellement joignables : de l'association, actifs, avec email. */
  private async loadRecipients(associationId: string, userIds: string[]): Promise<Recipient[]> {
    if (userIds.length === 0) return [];
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds }, associationId, status: 'ACTIVE' },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        country: true,
        timezone: true,
        preferences: { select: { language: true } },
      },
    });
    return users
      .filter((u) => !!u.email)
      .map(({ preferences, ...u }) => ({ ...u, email: u.email!, language: normalizeMailLang(preferences?.language) }));
  }

  private async inBatches<T>(items: T[], worker: (item: T) => Promise<void>): Promise<void> {
    for (let i = 0; i < items.length; i += BATCH_SIZE) {
      await Promise.allSettled(items.slice(i, i + BATCH_SIZE).map(worker));
    }
  }

  // ------------------------------------------------------------------
  // 1. Événement publié dont l'horaire / le lieu change
  // ------------------------------------------------------------------
  async notifyEventUpdated(args: {
    associationId: string;
    previous: EventLike;
    updated: EventLike;
    changes: EventChanges;
    inviteAll: boolean;
    specificMemberIds: string[];
    antennaIds: string[];
  }): Promise<void> {
    const { associationId, previous, updated, changes } = args;
    if (!changes.timeChanged && !changes.placeChanged) return;
    if (updated.startsAt.getTime() <= Date.now()) return; // événement déjà passé : inutile

    const [branding, userIds] = await Promise.all([
      this.loadBranding(associationId),
      this.resolveAudienceUserIds(associationId, args),
    ]);
    const recipients = await this.loadRecipients(associationId, userIds);
    if (recipients.length === 0) return;

    // 🌍 .ics une seule fois par langue (4 au maximum)
    const icsByLang = new Map<MailLang, string>();
    const icsFor = (lang: MailLang): string => {
      let ics = icsByLang.get(lang);
      if (!ics) {
        ics = buildEventIcs(eventToIcsInput(updated, branding.associationDomain, lang));
        icsByLang.set(lang, ics);
      }
      return ics;
    };

    await this.inBatches(recipients, async (u) => {
      const N = eventMailTexts(u.language).notif;
      const what = changes.timeChanged && changes.placeChanged ? N.whatBoth : changes.timeChanged ? N.whatTime : N.whatPlace;
      await this.notifications
        .createForUserWithPush({
          associationId,
          userId: u.id,
          type: NotificationType.SYSTEM_ALERT,
          title: N.updatedTitle,
          message: N.updatedMessage(what, updated.title),
          metadata: { kind: 'event', eventId: updated.id, change: 'updated' },
          pushTitle: N.updatedPushTitle,
          pushBody: N.updatedPushBody(updated.title, what.toLowerCase()),
        })
        .catch((err) => this.logger.error(`Échec notif modification (user ${u.id}) : ${(err as Error).message}`));

      await this.mailService
        .sendEventNotice({
          to: u.email,
          firstName: u.firstName,
          lastName: u.lastName,
          associationName: branding.associationName,
          eventTitle: updated.title,
          eventType: updated.type ?? 'OTHER',
          kind: 'update',
          startsAt: updated.startsAt,
          previousStartsAt: changes.timeChanged ? previous.startsAt : null,
          timeZone: resolveUserTimezone(u),
          isOnline: Boolean(updated.isOnline),
          meetingLink: updated.meetingLink,
          locationText: updated.locationText,
          logoUrl: branding.logoUrl,
          associationDomain: branding.associationDomain,
          icsContent: icsFor(u.language),
          language: u.language,
        })
        .catch((err) => this.logger.error(`Échec email modification (user ${u.id}) : ${(err as Error).message}`));
    });
  }

  // ------------------------------------------------------------------
  // 2. Rappels automatiques (24 h, 1 h avant…)
  // ------------------------------------------------------------------
  async runDueReminders(now: Date = new Date()): Promise<{
    skipped?: string;
    events: number;
    reminders: number;
    recipients: number;
  }> {
    if (process.env.EVENT_REMINDER_ENABLED === 'false') {
      return { skipped: 'EVENT_REMINDER_ENABLED=false', events: 0, reminders: 0, recipients: 0 };
    }
    if (this.running) {
      return { skipped: 'exécution déjà en cours', events: 0, reminders: 0, recipients: 0 };
    }

    this.running = true;
    try {
      const windows = parseReminderWindows(process.env.EVENT_REMINDER_WINDOWS_HOURS);
      const band = Math.min(Math.max(Number(process.env.EVENT_REMINDER_BAND_MINUTES) || 60, 10), 720);
      const horizon = new Date(now.getTime() + Math.max(...windows) * 3_600_000);

      const events = await this.prisma.event.findMany({
        where: { status: EventStatus.PUBLISHED, startsAt: { gt: now, lte: horizon } },
        select: {
          id: true,
          associationId: true,
          title: true,
          description: true,
          type: true,
          startsAt: true,
          endsAt: true,
          isOnline: true,
          meetingLink: true,
          locationText: true,
          updatedAt: true,
          antennas: { select: { id: true } },
          attendees: { select: { userId: true, status: true } },
        },
        orderBy: { startsAt: 'asc' },
        take: 500,
      });

      let reminders = 0;
      let recipientsTotal = 0;

      for (const event of events) {
        for (const windowHours of dueReminderWindows(event.startsAt, now, windows, band)) {
          try {
            const sent = await this.sendReminder(event, windowHours);
            if (sent !== null) {
              reminders += 1;
              recipientsTotal += sent;
            }
          } catch (err) {
            this.logger.error(
              `Échec du rappel H-${windowHours} pour l'événement ${event.id} : ${(err as Error).message}`,
            );
          }
        }
      }

      if (reminders > 0) {
        this.logger.log(`Rappels d'événements : ${reminders} envoi(s), ${recipientsTotal} destinataire(s).`);
      }
      return { events: events.length, reminders, recipients: recipientsTotal };
    } finally {
      this.running = false;
    }
  }

  /**
   * Réserve (verrou + journal) puis envoie un rappel. Retourne le nombre de
   * destinataires, ou null si ce rappel a déjà été fait / est en cours ailleurs.
   */
  private async sendReminder(
    event: EventLike & {
      associationId: string;
      antennas: { id: string }[];
      attendees: { userId: string; status: AttendanceStatus }[];
    },
    windowHours: number,
  ): Promise<number | null> {
    const key = `${event.id}|H${windowHours}|${event.startsAt.toISOString()}`;

    // Réservation atomique : verrou consultatif + journal, dans une courte transaction.
    const logId = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${key})) AS locked`;
      if (!rows[0]?.locked) return null;

      const existing = await tx.reminderRunLog.findFirst({
        where: {
          associationId: event.associationId,
          kind: ReminderKind.EVENT_REMINDER,
          details: { path: ['key'], equals: key },
        },
        select: { id: true },
      });
      if (existing) return null;

      const created = await tx.reminderRunLog.create({
        data: {
          associationId: event.associationId,
          kind: ReminderKind.EVENT_REMINDER,
          details: {
            key,
            eventId: event.id,
            windowHours,
            startsAt: event.startsAt.toISOString(),
            title: `Rappel ${reminderLabel(windowHours)} : ${event.title}`,
            audienceType: 'EVENT',
          } as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      return created.id;
    });
    if (!logId) return null;

    const [branding, userIds] = await Promise.all([
      this.loadBranding(event.associationId),
      this.resolveReminderAudience(event),
    ]);

    const declined = new Set(
      event.attendees.filter((a) => a.status === AttendanceStatus.DECLINED).map((a) => a.userId),
    );
    const recipients = await this.loadRecipients(
      event.associationId,
      userIds.filter((id) => !declined.has(id)),
    );

    const icsByLang = new Map<MailLang, string>();
    const icsFor = (lang: MailLang): string => {
      let ics = icsByLang.get(lang);
      if (!ics) {
        ics = buildEventIcs(eventToIcsInput(event, branding.associationDomain, lang));
        icsByLang.set(lang, ics);
      }
      return ics;
    };
    let success = 0;
    let failed = 0;

    await this.inBatches(recipients, async (u) => {
      try {
        const label = reminderLabel(windowHours, u.language); // 🌍 « dans 24 h » / « in 24 h »…
        const N = eventMailTexts(u.language).notif;
        await this.notifications.createForUserWithPush({
          associationId: event.associationId,
          userId: u.id,
          type: NotificationType.EVENT_REMINDER,
          title: N.reminderTitle,
          message: N.reminderMessage(event.title, label),
          metadata: { kind: 'event', eventId: event.id, windowHours },
          pushTitle: N.reminderPushTitle,
          pushBody: N.reminderPushBody(event.title, label),
        });

        await this.mailService.sendEventNotice({
          to: u.email,
          firstName: u.firstName,
          lastName: u.lastName,
          associationName: branding.associationName,
          eventTitle: event.title,
          eventType: event.type ?? 'OTHER',
          kind: 'reminder',
          reminderLabel: label,
          startsAt: event.startsAt,
          timeZone: resolveUserTimezone(u),
          isOnline: Boolean(event.isOnline),
          meetingLink: event.meetingLink,
          locationText: event.locationText,
          logoUrl: branding.logoUrl,
          associationDomain: branding.associationDomain,
          icsContent: icsFor(u.language),
          language: u.language,
        });
        success += 1;
      } catch (err) {
        failed += 1;
        this.logger.error(`Échec rappel (user ${u.id}, événement ${event.id}) : ${(err as Error).message}`);
      }
    });

    await this.prisma.reminderRunLog
      .update({
        where: { id: logId },
        data: { recipientsCount: recipients.length, successCount: success, failedCount: failed },
      })
      .catch((err) => this.logger.error(`Journal de rappel non mis à jour : ${(err as Error).message}`));

    return recipients.length;
  }

  /** Destinataires d'un rappel : ceux de la convocation, sinon règle de publication. */
  private async resolveReminderAudience(
    event: EventLike & {
      associationId: string;
      antennas: { id: string }[];
      attendees: { userId: string; status: AttendanceStatus }[];
    },
  ): Promise<string[]> {
    // 1) Destinataires des notifications de publication / modification de CET événement.
    // (une notification par membre : on lit les destinataires, pas les notifications)
    const notified = await this.prisma.notificationRecipient.findMany({
      where: {
        notification: {
          associationId: event.associationId,
          type: { in: [NotificationType.EVENT_PUBLISHED, NotificationType.SYSTEM_ALERT] },
          payload: { path: ['eventId'], equals: event.id },
        },
      },
      select: { userId: true },
      distinct: ['userId'],
      take: 10000,
    });
    if (notified.length > 0) return notified.map((r) => r.userId);

    // 2) Événement publié avant cette version : invités nommés (lignes INVITED), sinon antennes / association.
    const invited = event.attendees.filter((a) => a.status === AttendanceStatus.INVITED).map((a) => a.userId);
    if (invited.length > 0) {
      return this.resolveAudienceUserIds(event.associationId, {
        inviteAll: false,
        specificMemberIds: event.attendees.map((a) => a.userId),
        antennaIds: [],
      });
    }
    return this.resolveAudienceUserIds(event.associationId, {
      inviteAll: true,
      specificMemberIds: [],
      antennaIds: event.antennas.map((a) => a.id),
    });
  }
}
