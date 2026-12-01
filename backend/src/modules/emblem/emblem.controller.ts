// backend/src/modules/emblem/emblem.controller.ts
//
// v1.0 — 🆕 NOUVEAU : routes de l'emblème.
//   • GET /api/emblem              (connecté)     emblème de SON association
//   • GET /api/super-admin/emblem  (SUPER_ADMIN)  réglage + catalogue des drapeaux
//   • PUT /api/super-admin/emblem  (SUPER_ADMIN)  { mode, countryCode?, colors?, direction?, imageFileId? }
//
import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { SaveEmblemDto } from './emblem.dto';
import { EmblemService } from './emblem.service';

@Controller('emblem')
@UseGuards(JwtAuthGuard)
export class EmblemController {
  constructor(private readonly emblem: EmblemService) {}

  @Get()
  read(@CurrentUser() user: AuthUser) {
    return this.emblem.getForUser(user);
  }
}

@Controller('super-admin/emblem')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class SuperAdminEmblemController {
  constructor(private readonly emblem: EmblemService) {}

  @Get()
  settings(@CurrentUser() user: AuthUser) {
    return this.emblem.getSettings(user);
  }

  @Put()
  save(@CurrentUser() user: AuthUser, @Body() dto: SaveEmblemDto) {
    return this.emblem.save(user, dto);
  }
}
