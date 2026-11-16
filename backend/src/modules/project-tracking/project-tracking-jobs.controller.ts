// backend/src/modules/project-tracking/project-tracking-jobs.controller.ts
//
// v1.0 — 🆕 NOUVEAU : GET /jobs/run-follow-up-reminders — point d'entrée pour un cron externe
//   (cron-job.org, GitHub Actions…), à appeler une fois par jour. Même protection que
//   GET /jobs/run-scheduled : JOBS_SECRET en Bearer (route fermée si le secret est absent, via
//   isValidBearerSecret) et coupe-circuit JOBS_ENABLED. Sans danger si le cron interne tourne aussi :
//   chaque rappel est réservé une seule fois par période en base (FollowUpReminderLog).
//
import { Controller, Get, Headers, UnauthorizedException } from '@nestjs/common';
import { isValidBearerSecret } from '../../common/utils/bearer-secret.util';
import { ProjectTrackingRemindersService } from './project-tracking-reminders.service';

@Controller('jobs')
export class ProjectTrackingJobsController {
  constructor(private readonly reminders: ProjectTrackingRemindersService) {}

  @Get('run-follow-up-reminders')
  async run(@Headers('authorization') auth: string) {
    if (!isValidBearerSecret(auth, process.env.JOBS_SECRET)) {
      throw new UnauthorizedException();
    }
    if (process.env.JOBS_ENABLED !== 'true') {
      return { skipped: true, reason: 'JOBS_ENABLED désactivé' };
    }
    return this.reminders.runReminders();
  }
}
