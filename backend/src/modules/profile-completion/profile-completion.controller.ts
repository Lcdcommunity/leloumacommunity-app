// backend/src/modules/profile-completion/profile-completion.controller.ts
//
// v1.1 — 🆕 AJOUT : POST /profile-completion/test (e-mail de test au super admin).
//
// v1.0 — 🆕 NOUVEAU : routes de l'invitation à compléter le profil.
//   • GET  /api/profile-completion/me         (MEMBER)       alerte du tableau de bord { show, percent, missing[] }
//   • GET  /api/profile-completion/admin      (SUPER_ADMIN)  réglages + catalogue des champs + statistiques
//   • PUT  /api/profile-completion/settings   (SUPER_ADMIN)  réglages (activation, fréquence, champs indispensables…)
//   • GET  /api/profile-completion/preview    (SUPER_ADMIN)  aperçu de l'e-mail de rappel (sujet + html + texte)
//   • POST /api/profile-completion/test       (SUPER_ADMIN)  e-mail de test envoyé à MON adresse (aucune trace)
//   • GET  /api/jobs/run-profile-reminders    (JOBS_SECRET)  cron externe (idem /jobs/run-late-reminders)
//
import { Body, Controller, Get, Headers, Post, Put, UnauthorizedException, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { isValidBearerSecret } from '../../common/utils/bearer-secret.util';
import { ProfileCompletionService } from './profile-completion.service';

@Controller('profile-completion')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProfileCompletionMemberController {
  constructor(private readonly svc: ProfileCompletionService) {}

  @Get('me')
  @Roles(UserRole.MEMBER)
  me(@CurrentUser() user: AuthUser) {
    return this.svc.getMyCompletion(user);
  }
}

@Controller('profile-completion')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class ProfileCompletionAdminController {
  constructor(private readonly svc: ProfileCompletionService) {}

  @Get('admin')
  admin(@CurrentUser() user: AuthUser) {
    return this.svc.getAdminView(user);
  }

  @Put('settings')
  save(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    return this.svc.saveSettings(user, body ?? {});
  }

  @Post('test')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  test(@CurrentUser() user: AuthUser) {
    return this.svc.sendTest(user);
  }

  @Get('preview')
  preview(@CurrentUser() user: AuthUser) {
    return this.svc.previewEmail(user);
  }
}

@Controller('jobs')
export class ProfileCompletionJobsController {
  constructor(private readonly svc: ProfileCompletionService) {}

  @Get('run-profile-reminders')
  async run(@Headers('authorization') auth: string) {
    if (!isValidBearerSecret(auth, process.env.JOBS_SECRET)) throw new UnauthorizedException();
    if (process.env.JOBS_ENABLED !== 'true') return { skipped: true, reason: 'JOBS_ENABLED désactivé' };
    return this.svc.runAuto();
  }
}
