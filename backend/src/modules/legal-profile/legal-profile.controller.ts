// backend/src/modules/legal-profile/legal-profile.controller.ts
//
// v1.0 — 🆕 NOUVEAU : routes du module « Mentions légales & confidentialité ».
//   • GET  /api/public/legal?domain=&code=              (public) documents prêts à afficher
//   • GET  /api/legal-profile/current                   (SUPER_ADMIN) profil + documents de SON association
//   • PUT  /api/legal-profile/current                   (SUPER_ADMIN) enregistre
//   • POST /api/legal-profile/preview                   (SUPER_ADMIN) aperçu sans écriture
//   • GET/PUT /api/system-admin/legal/associations/:id  (SYSTEM_ADMIN) n'importe quelle association
//   • POST /api/system-admin/legal/preview              (SYSTEM_ADMIN) aperçu ({ associationId | associationFacts, profile })
//   Routes à préfixe statique (`current`, `preview`) déclarées AVANT les routes paramétrées.
//
import { Body, Controller, Get, Post, Put, Query, Param, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { LegalProfileService } from './legal-profile.service';

@Controller('public/legal')
export class LegalPublicController {
  constructor(private readonly legal: LegalProfileService) {}

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  get(@Query('domain') domain?: string, @Query('code') code?: string) {
    return this.legal.getPublic(domain, code);
  }
}

@Controller('legal-profile')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LegalSuperAdminController {
  constructor(private readonly legal: LegalProfileService) {}

  @Get('current')
  @Roles(UserRole.SUPER_ADMIN)
  current(@CurrentUser() user: AuthUser) {
    return this.legal.getForAdmin(user.associationId);
  }

  @Put('current')
  @Roles(UserRole.SUPER_ADMIN)
  save(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    return this.legal.save(user, user.associationId, body ?? {});
  }

  @Post('preview')
  @Roles(UserRole.SUPER_ADMIN)
  preview(@CurrentUser() user: AuthUser, @Body() body: Record<string, unknown>) {
    return this.legal.preview(user.associationId, null, body ?? {});
  }
}

@Controller('system-admin/legal')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LegalSystemAdminController {
  constructor(private readonly legal: LegalProfileService) {}

  @Post('preview')
  @Roles(UserRole.SYSTEM_ADMIN)
  preview(@Body() body: Record<string, unknown>) {
    const { associationId, associationFacts, profile } = (body ?? {}) as {
      associationId?: string;
      associationFacts?: unknown;
      profile?: unknown;
    };
    return this.legal.preview(associationId || null, associationFacts, profile ?? {});
  }

  @Get('associations/:id')
  @Roles(UserRole.SYSTEM_ADMIN)
  get(@Param('id') id: string) {
    return this.legal.getForAdmin(id);
  }

  @Put('associations/:id')
  @Roles(UserRole.SYSTEM_ADMIN)
  save(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: Record<string, unknown>) {
    return this.legal.save(user, id, body ?? {});
  }
}
