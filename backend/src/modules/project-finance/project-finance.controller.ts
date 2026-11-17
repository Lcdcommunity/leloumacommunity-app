// backend/src/modules/project-finance/project-finance.controller.ts
//
// v1.0 — 🆕 NOUVEAU (audit des projets) : routes du budget réalisé et du cycle de vie des projets.
//   GET   /project-finance/summary?ids=a,b,c           — prévu / réalisé / engagé / reste (tous rôles, visibilité de la liste)
//   GET   /project-finance/:projectId                  — idem + dépenses rattachées (admins)
//   GET   /project-finance/:projectId/linkable-expenses — dépenses proposables au rattachement (admins)
//   PATCH /project-finance/expenses/:expenseId/project — { projectId: string | null } (admins)
//   PATCH /project-finance/:projectId/status           — { status, comment? } (admins ; « à valider » : bureau)
//
import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { ProjectFinanceService } from './project-finance.service';

@Controller('project-finance')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProjectFinanceController {
  constructor(private readonly service: ProjectFinanceService) {}

  @Get('summary')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN, UserRole.ANTENNA_ADMIN, UserRole.MEMBER)
  summary(@CurrentUser() user: AuthUser, @Query('ids') ids?: string) {
    return this.service.summaries(user, (ids ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  }

  // ⚠️ Déclarée AVANT ':projectId' pour que « expenses » ne soit pas lu comme un identifiant de projet.
  @Patch('expenses/:expenseId/project')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN, UserRole.ANTENNA_ADMIN)
  linkExpense(
    @CurrentUser() user: AuthUser,
    @Param('expenseId') expenseId: string,
    @Body('projectId') projectId?: string | null,
  ) {
    return this.service.setExpenseProject(user, expenseId, projectId ? String(projectId) : null);
  }

  @Get(':projectId/linkable-expenses')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN, UserRole.ANTENNA_ADMIN)
  linkable(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string, @Query('q') q?: string) {
    return this.service.linkable(user, projectId, q);
  }

  @Patch(':projectId/status')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN, UserRole.ANTENNA_ADMIN)
  status(
    @CurrentUser() user: AuthUser,
    @Param('projectId') projectId: string,
    @Body() body: { status?: string; comment?: string },
  ) {
    return this.service.changeStatus(user, projectId, body?.status, body?.comment);
  }

  @Get(':projectId')
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN, UserRole.ANTENNA_ADMIN, UserRole.MEMBER)
  detail(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string) {
    return this.service.detail(user, projectId);
  }
}
