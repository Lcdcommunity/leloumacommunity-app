// backend/src/modules/form-lists/form-lists.controller.ts
//
// v1.0 — 🆕 NOUVEAU : routes des listes de formulaires.
//   • GET  /api/form-lists                              (connecté)     listes de SON association
//   • GET  /api/public/form-lists?domain=&code=         (public)       pays seulement (page d'inscription)
//   • GET  /api/super-admin/form-lists                  (SUPER_ADMIN)  listes + valeurs utilisées par les fiches
//   • PUT  /api/super-admin/form-lists/:code            (SUPER_ADMIN)  { items, label?, allowOther }
//   • POST /api/super-admin/form-lists/:code/replace    (SUPER_ADMIN)  { from, to, parent? } renomme / fusionne
//
import { Body, Controller, Get, Header, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { ReplaceFormListValueDto, SaveFormListDto } from './form-lists.dto';
import { FormListsService } from './form-lists.service';

@Controller('form-lists')
@UseGuards(JwtAuthGuard)
export class FormListsController {
  constructor(private readonly formLists: FormListsService) {}

  @Get()
  read(@CurrentUser() user: AuthUser) {
    return this.formLists.getForUser(user);
  }
}

@Controller('public/form-lists')
export class PublicFormListsController {
  constructor(private readonly formLists: FormListsService) {}

  @Get()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Header('Cache-Control', 'public, max-age=30')
  read(@Query('domain') domain?: string, @Query('code') code?: string) {
    return this.formLists.getPublic(domain, code);
  }
}

@Controller('super-admin/form-lists')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class SuperAdminFormListsController {
  constructor(private readonly formLists: FormListsService) {}

  @Get()
  overview(@CurrentUser() user: AuthUser) {
    return this.formLists.getOverview(user);
  }

  @Put(':code')
  save(@CurrentUser() user: AuthUser, @Param('code') code: string, @Body() dto: SaveFormListDto) {
    return this.formLists.save(user, code, dto);
  }

  @Post(':code/replace')
  replace(@CurrentUser() user: AuthUser, @Param('code') code: string, @Body() dto: ReplaceFormListValueDto) {
    return this.formLists.replaceValue(user, code, dto);
  }
}
