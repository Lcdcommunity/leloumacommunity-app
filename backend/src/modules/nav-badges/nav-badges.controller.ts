// backend/src/modules/nav-badges/nav-badges.controller.ts
// v1.0 — 🆕 NOUVEAU : GET /nav-badges — chacun ne reçoit que les compteurs de son rôle et de son périmètre.
import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { NavBadgesService } from './nav-badges.service';

@Controller('nav-badges')
@UseGuards(JwtAuthGuard)
export class NavBadgesController {
  constructor(private readonly service: NavBadgesService) {}

  @Get()
  getMine(@CurrentUser() user: AuthUser) {
    return this.service.getBadges(user);
  }
}
