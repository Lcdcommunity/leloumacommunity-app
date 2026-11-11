// backend/src/modules/events/event-reminders.scheduler.ts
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
import { EventNotificationsService } from './event-notifications.service';

@Injectable()
export class EventRemindersScheduler {
  private readonly logger = new Logger(EventRemindersScheduler.name);

  constructor(private readonly eventNotifications: EventNotificationsService) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async tick(): Promise<void> {
    if ((process.env.SCHEDULER_ENABLED || 'true') !== 'true') return;
    try {
      await this.eventNotifications.runDueReminders();
    } catch (error) {
      this.logger.error(`[CRON] Échec des rappels d'événements : ${(error as Error).message}`);
    }
  }
}
