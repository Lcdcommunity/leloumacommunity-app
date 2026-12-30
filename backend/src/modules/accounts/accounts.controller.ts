// backend/src/modules/accounts/accounts.controller.ts
//
// v1.0 — 🆕 POST /accounts/:userId/temporary-password (réinitialisation par un administrateur).
//
import { Controller, Param, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { AccountResetService } from './account-reset.service';

@Controller('accounts')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ANTENNA_ADMIN, UserRole.SUPER_ADMIN, UserRole.SYSTEM_ADMIN)
export class AccountsController {
  constructor(private readonly reset: AccountResetService) {}

  @Post(':userId/temporary-password')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  temporaryPassword(@Param('userId') userId: string, @CurrentUser() actor: AuthUser) {
    return this.reset.createTemporaryPassword(actor, userId);
  }
}
