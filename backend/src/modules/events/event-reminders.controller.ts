// backend/src/modules/events/event-reminders.controller.ts
//
// v1.0 — 🆕 NOUVEAU : GET /jobs/run-event-reminders — point d'entrée pour un cron
//   externe (cron-job.org, GitHub Actions…), à appeler toutes les 10 à 15 minutes.
//   Même protection que GET /jobs/run-scheduled : JOBS_SECRET en Bearer (route
//   fermée si le secret est absent) et coupe-circuit JOBS_ENABLED. Sans danger
//   si le cron interne (EventRemindersScheduler) tourne aussi : chaque rappel
//   est réservé une seule fois en base (voir EventNotificationsService).
//
import { Controller, Get, Headers, UnauthorizedException } from '@nestjs/common';
import { isValidBearerSecret } from '../../common/utils/bearer-secret.util';
import { EventNotificationsService } from './event-notifications.service';

@Controller('jobs')
export class EventRemindersController {
  constructor(private readonly eventNotifications: EventNotificationsService) {}

  @Get('run-event-reminders')
  async run(@Headers('authorization') auth: string) {
    if (!isValidBearerSecret(auth, process.env.JOBS_SECRET)) {
      throw new UnauthorizedException();
    }
    if (process.env.JOBS_ENABLED !== 'true') {
      return { skipped: true, reason: 'JOBS_ENABLED désactivé' };
    }
    return this.eventNotifications.runDueReminders();
  }
}
