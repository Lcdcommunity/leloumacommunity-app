// backend/src/modules/project-votes/project-votes.controller.ts
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : routes du vote des membres sur un projet
//   (préfixe /api/project-votes). Routes à préfixe statique (`mine`, `admin`, `project/`) déclarées AVANT
//   les routes `:sessionId/...`. Ouverture / clôture / annulation / décision : bureau uniquement (service).
//
import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { ProjectVotesService } from './project-votes.service';

const ALL = [UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN, UserRole.ANTENNA_ADMIN, UserRole.MEMBER];
const ADMINS = [UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN, UserRole.ANTENNA_ADMIN];
const BUREAU = [UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN];

@Controller('project-votes')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProjectVotesController {
  constructor(private readonly votes: ProjectVotesService) {}

  @Get('mine')
  @Roles(UserRole.MEMBER)
  mine(@CurrentUser() user: AuthUser) {
    return this.votes.listMine(user);
  }

  @Get('admin')
  @Roles(...ADMINS)
  admin(@CurrentUser() user: AuthUser, @Query('status') status?: string) {
    return this.votes.listAdmin(user, status);
  }

  @Get('project/:projectId')
  @Roles(...ALL)
  forProject(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string) {
    return this.votes.forProject(user, projectId);
  }

  @Post('project/:projectId/open')
  @Roles(...BUREAU)
  open(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string, @Body() body: Record<string, unknown>) {
    return this.votes.open(user, projectId, body ?? {});
  }

  @Post(':sessionId/vote')
  @Roles(UserRole.MEMBER)
  vote(@CurrentUser() user: AuthUser, @Param('sessionId') id: string, @Body() body: Record<string, unknown>) {
    return this.votes.cast(user, id, body ?? {});
  }

  @Post(':sessionId/close')
  @Roles(...BUREAU)
  close(@CurrentUser() user: AuthUser, @Param('sessionId') id: string) {
    return this.votes.close(user, id);
  }

  @Post(':sessionId/cancel')
  @Roles(...BUREAU)
  cancel(@CurrentUser() user: AuthUser, @Param('sessionId') id: string) {
    return this.votes.cancel(user, id);
  }

  @Post(':sessionId/apply')
  @Roles(...BUREAU)
  apply(@CurrentUser() user: AuthUser, @Param('sessionId') id: string, @Body() body: Record<string, unknown>) {
    return this.votes.apply(user, id, body ?? {});
  }
}
