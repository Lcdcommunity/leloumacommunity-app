// backend/src/modules/public-showcase/showcase.controller.ts
//
// v1.0 — 🆕 NOUVEAU : routes de la vitrine publique des projets.
//   • GET   /api/public/projects?domain=&code=        (public)       projets à afficher sur la page d'accueil
//   • GET   /api/showcase/admin                        (SUPER_ADMIN)  réglages + projets de SON association
//   • PUT   /api/showcase/settings                     (SUPER_ADMIN)  { enabled, mode, statuses, maxItems }
//   • PATCH /api/showcase/projects/:projectId          (SUPER_ADMIN)  { selected: boolean } (mode MANUEL)
//   Routes à préfixe statique déclarées AVANT les routes paramétrées.
//
import { Body, Controller, Get, Header, Param, Patch, Put, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { ShowcaseService } from './showcase.service';

@Controller('public/projects')
export class PublicProjectsController {
  constructor(private readonly showcase: ShowcaseService) {}

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Header('Cache-Control', 'public, max-age=30')
  list(@Query('domain') domain?: string, @Query('code') code?: string) {
    return this.showcase.getPublic(domain, code);
  }
}

@Controller('showcase')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class ShowcaseAdminController {
  constructor(private readonly showcase: ShowcaseService) {}

  @Get('admin')
  admin(@CurrentUser() user: AuthUser) {
    return this.showcase.getAdmin(user);
  }

  @Put('settings')
  saveSettings(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    return this.showcase.saveSettings(user, body ?? {});
  }

  @Patch('projects/:projectId')
  select(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string, @Body() body: { selected?: unknown }) {
    return this.showcase.setProjectSelected(user, projectId, body?.selected === true);
  }
}
