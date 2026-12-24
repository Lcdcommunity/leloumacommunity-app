// backend/src/modules/events/event-reminders.scheduler.ts
//
// v1.1 — 🔥 CORRIGÉ (quota de la base) : le cron passe toujours toutes les 10 minutes, mais il
//   n'interroge PLUS la base à chaque passage. Il garde en mémoire les heures des prochains rappels et
//   ne lit la base que (1) quand l'un d'eux arrive à échéance, ou (2) toutes les 60 minutes pour voir
//   les nouveaux événements (EVENT_REMINDER_REFRESH_MINUTES). Entre-temps, la base peut s'endormir.
//   Avant : la requête toutes les 10 minutes a épuisé les 100 CU-heures mensuelles de Neon.
//
// v1.0 — 🆕 NOUVEAU : cron interne (process long, ex. Render) qui déclenche les
//   rappels d'événements toutes les 10 minutes. Respecte SCHEDULER_ENABLED
//   (comme SchedulerService) et EVENT_REMINDER_ENABLED (coupe-circuit propre aux
//   rappels). Si vous préférez un cron externe (/jobs/run-event-reminders),
//   mettez SCHEDULER_ENABLED=false ou laissez les deux : la réservation en base
//   empêche tout doublon.
//
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { EventStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EventNotificationsService } from './event-notifications.service';
import { parseReminderWindows } from './event-notifications.util';
import { refreshMinutes, shouldQuery, upcomingDueTimes } from './event-reminders-plan';

@Injectable()
export class EventRemindersScheduler {
  private readonly logger = new Logger(EventRemindersScheduler.name);
  private lastRunAt: number | null = null;
  private plan: number[] = [];

  constructor(
    private readonly eventNotifications: EventNotificationsService,
    private readonly prisma: PrismaService,
  ) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async tick(): Promise<void> {
    if ((process.env.SCHEDULER_ENABLED || 'true') !== 'true') return;
    if (process.env.EVENT_REMINDER_ENABLED === 'false') return;

    const now = Date.now();
    const refresh = refreshMinutes(
      process.env.EVENT_REMINDER_REFRESH_MINUTES,
      process.env.EVENT_REMINDER_BAND_MINUTES,
    );
    // Rien à faire : aucune requête, la base reste endormie.
    if (!shouldQuery(this.lastRunAt, this.plan, now, refresh)) return;

    try {
      await this.eventNotifications.runDueReminders(new Date(now));
      this.plan = await this.buildPlan(now, refresh);
      this.lastRunAt = now;
    } catch (error) {
      // lastRunAt inchangé : nouvel essai au prochain passage.
      this.logger.error(`[CRON] Échec des rappels d'événements : ${(error as Error).message}`);
    }
  }

  /** Heures des rappels à venir, jusqu'à la prochaine lecture de la base (avec une marge). */
  private async buildPlan(now: number, refresh: number): Promise<number[]> {
    const windows = parseReminderWindows(process.env.EVENT_REMINDER_WINDOWS_HOURS);
    const horizonMinutes = Math.max(...windows) * 60 + refresh + 10;
    const events = await this.prisma.event.findMany({
      where: {
        status: EventStatus.PUBLISHED,
        startsAt: { gt: new Date(now), lte: new Date(now + horizonMinutes * 60_000) },
      },
      select: { startsAt: true },
      orderBy: { startsAt: 'asc' },
      take: 500,
    });
    return upcomingDueTimes(
      events.map((event) => event.startsAt),
      windows,
      now,
    );
  }
}
