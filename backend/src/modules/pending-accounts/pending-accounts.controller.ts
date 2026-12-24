// backend/src/modules/pending-accounts/pending-accounts.controller.ts
//
// v1.0 — 🆕 NOUVEAU : réglage du rappel (SUPER_ADMIN) et déclenchement par cron externe (JOBS_SECRET).
//   • GET  /api/pending-accounts-reminder            réglage + état SMTP
//   • GET  /api/pending-accounts-reminder/stats      en attente / au-delà du délai / validés ce mois
//   • PUT  /api/pending-accounts-reminder            { enabled, delayDays, repeatDays }
//   • POST /api/pending-accounts-reminder/test       e-mail d'exemple à MON adresse
//   • GET  /api/jobs/run-pending-account-reminders   cron externe
//
import { Body, Controller, Get, Headers, Post, Put, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { isValidBearerSecret } from '../../common/utils/bearer-secret.util';
import { PendingAccountsService } from './pending-accounts.service';

@Controller('pending-accounts-reminder')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class PendingAccountsController {
  constructor(private readonly svc: PendingAccountsService) {}

  @Get()
  view(@CurrentUser() user: AuthUser) {
    return this.svc.getView(user);
  }

  @Get('stats')
  stats(@CurrentUser() user: AuthUser) {
    return this.svc.getStats(user);
  }

  @Put()
  save(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    return this.svc.saveSettings(user, body);
  }

  @Post('test')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  test(@CurrentUser() user: AuthUser) {
    return this.svc.sendTest(user);
  }
}

@Controller('jobs')
export class PendingAccountsJobsController {
  constructor(private readonly svc: PendingAccountsService) {}

  @Get('run-pending-account-reminders')
  async run(@Headers('authorization') auth: string) {
    if (!isValidBearerSecret(auth, process.env.JOBS_SECRET)) throw new UnauthorizedException();
    if (process.env.JOBS_ENABLED !== 'true') return { skipped: true, reason: 'JOBS_ENABLED désactivé' };
    return this.svc.runAuto();
  }
}
