// backend/src/modules/accounts/phones.controller.ts
//
// v1.0 — 🆕 GET /accounts/phones/me (tout compte) ; GET /accounts/phones et POST /accounts/phones/format (super admin).
//
import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { PhonesService } from './phones.service';

@Controller('accounts/phones')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PhonesController {
  constructor(private readonly phones: PhonesService) {}

  @Get('me')
  mine(@CurrentUser() user: AuthUser) {
    return this.phones.mine(user.id);
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN)
  report(@CurrentUser() user: AuthUser) {
    return this.phones.report(user);
  }

  @Post('format')
  @Roles(UserRole.SUPER_ADMIN)
  format(@CurrentUser() user: AuthUser) {
    return this.phones.format(user);
  }
}
