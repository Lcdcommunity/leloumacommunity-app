// backend/src/modules/late-reminders/late-reminders.controller.ts
//
// v1.1 — 🧪 AJOUT : POST /late-reminders/test.
//
// v1.0 — 🆕 NOUVEAU : routes des relances de cotisation en retard.
//   • GET  /api/late-reminders/my-banner         (MEMBER)       bandeau d'accueil du membre en retard
//   • GET  /api/late-reminders/admin             (SUPER_ADMIN)  réglages + aperçu + antennes
//   • PUT  /api/late-reminders/settings          (SUPER_ADMIN)  réglages (activation, fréquence, message, numéro…)
//   • POST /api/late-reminders/candidates        (SUPER_ADMIN)  membres en retard filtrés { antennaIds, q }
//   • POST /api/late-reminders/test              (SUPER_ADMIN)  relance de test sur MES appareils (aucun compteur)
//   • POST /api/late-reminders/send              (SUPER_ADMIN)  envoi manuel { antennaIds, q, userIds, onlyNotReminded, title, message }
//   • GET  /api/jobs/run-late-reminders          (JOBS_SECRET)  cron externe (idem /jobs/run-follow-up-reminders)
//
import { Body, Controller, Get, Headers, Post, Put, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { isValidBearerSecret } from '../../common/utils/bearer-secret.util';
import { LateRemindersService } from './late-reminders.service';

@Controller('late-reminders')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LateRemindersMemberController {
  constructor(private readonly svc: LateRemindersService) {}

  @Get('my-banner')
  @Roles(UserRole.MEMBER)
  banner(@CurrentUser() user: AuthUser) {
    return this.svc.getMyBanner(user);
  }
}

@Controller('late-reminders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class LateRemindersAdminController {
  constructor(private readonly svc: LateRemindersService) {}

  @Get('admin')
  admin(@CurrentUser() user: AuthUser) {
    return this.svc.getAdminView(user);
  }

  @Put('settings')
  save(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    return this.svc.saveSettings(user, body ?? {});
  }

  @Post('candidates')
  candidates(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    return this.svc.listCandidates(user, body ?? {});
  }

  @Post('test')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  test(@CurrentUser() user: AuthUser) {
    return this.svc.sendTest(user);
  }

  @Post('send')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  send(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    return this.svc.sendManual(user, body ?? {});
  }
}

@Controller('jobs')
export class LateRemindersJobsController {
  constructor(private readonly svc: LateRemindersService) {}

  @Get('run-late-reminders')
  async run(@Headers('authorization') auth: string) {
    if (!isValidBearerSecret(auth, process.env.JOBS_SECRET)) throw new UnauthorizedException();
    if (process.env.JOBS_ENABLED !== 'true') return { skipped: true, reason: 'JOBS_ENABLED désactivé' };
    return this.svc.runAuto();
  }
}
