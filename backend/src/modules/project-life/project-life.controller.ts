// backend/src/modules/project-life/project-life.controller.ts
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : routes du module « vie du projet » (préfixe /api/project-life).
//   Les routes à préfixe statique (`journal/`, `milestones/`, `fundings/`, `progress`) sont déclarées AVANT
//   les routes `:projectId/...` pour ne jamais être lues comme un identifiant de projet.
//   Autorisation fine (périmètre d'antenne, droit canManageProjects, responsable du projet) : ProjectAccessService.
//
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { ProjectJournalService } from './project-journal.service';
import { ProjectMilestonesService } from './project-milestones.service';
import { ProjectFundingsService } from './project-fundings.service';
import { ProjectProgressService } from './project-progress.service';

const ALL = [UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN, UserRole.ANTENNA_ADMIN, UserRole.MEMBER];
// Écriture : les administrateurs ET le responsable du projet (simple membre) — le service tranche.
const WRITERS = ALL;
const ADMINS = [UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN, UserRole.ANTENNA_ADMIN];

@Controller('project-life')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProjectLifeController {
  constructor(
    private readonly journal: ProjectJournalService,
    private readonly milestones: ProjectMilestonesService,
    private readonly fundings: ProjectFundingsService,
    private readonly progress: ProjectProgressService,
  ) {}

  // ── Avancement ───────────────────────────────────────────────────────────
  @Get('progress')
  @Roles(...ALL)
  progressBatch(@CurrentUser() user: AuthUser, @Query('ids') ids?: string) {
    return this.progress.batch(user, (ids ?? '').split(',').map((s) => s.trim()).filter(Boolean));
  }

  // ── Journal (actions sur une actualité) ──────────────────────────────────
  @Patch('journal/:updateId')
  @Roles(...WRITERS)
  updateJournal(@CurrentUser() user: AuthUser, @Param('updateId') id: string, @Body() body: Record<string, unknown>) {
    return this.journal.update(user, id, body ?? {});
  }

  @Delete('journal/:updateId')
  @Roles(...WRITERS)
  deleteJournal(@CurrentUser() user: AuthUser, @Param('updateId') id: string) {
    return this.journal.remove(user, id);
  }

  // ── Jalons (actions sur un jalon) ────────────────────────────────────────
  @Post('milestones/:milestoneId/complete')
  @Roles(...WRITERS)
  completeMilestone(@CurrentUser() user: AuthUser, @Param('milestoneId') id: string) {
    return this.milestones.complete(user, id);
  }

  @Post('milestones/:milestoneId/reopen')
  @Roles(...WRITERS)
  reopenMilestone(@CurrentUser() user: AuthUser, @Param('milestoneId') id: string) {
    return this.milestones.reopen(user, id);
  }

  @Patch('milestones/:milestoneId')
  @Roles(...WRITERS)
  updateMilestone(@CurrentUser() user: AuthUser, @Param('milestoneId') id: string, @Body() body: Record<string, unknown>) {
    return this.milestones.update(user, id, body ?? {});
  }

  @Delete('milestones/:milestoneId')
  @Roles(...WRITERS)
  deleteMilestone(@CurrentUser() user: AuthUser, @Param('milestoneId') id: string) {
    return this.milestones.remove(user, id);
  }

  // ── Financeurs (actions sur un financement) ──────────────────────────────
  @Post('fundings/:fundingId/receive')
  @Roles(...ADMINS)
  receiveFunding(@CurrentUser() user: AuthUser, @Param('fundingId') id: string, @Body() body: Record<string, unknown>) {
    return this.fundings.receive(user, id, body ?? {});
  }

  @Patch('fundings/:fundingId')
  @Roles(...ADMINS)
  updateFunding(@CurrentUser() user: AuthUser, @Param('fundingId') id: string, @Body() body: Record<string, unknown>) {
    return this.fundings.update(user, id, body ?? {});
  }

  @Delete('fundings/:fundingId')
  @Roles(...ADMINS)
  deleteFunding(@CurrentUser() user: AuthUser, @Param('fundingId') id: string) {
    return this.fundings.remove(user, id);
  }

  // ── Par projet ───────────────────────────────────────────────────────────
  @Get(':projectId/overview')
  @Roles(...ALL)
  overview(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string) {
    return this.progress.overview(user, projectId);
  }

  @Get(':projectId/journal')
  @Roles(...ALL)
  listJournal(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string, @Query('limit') limit?: string) {
    return this.journal.list(user, projectId, limit ? Number(limit) : undefined);
  }

  @Post(':projectId/journal')
  @Roles(...WRITERS)
  createJournal(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string, @Body() body: Record<string, unknown>) {
    return this.journal.create(user, projectId, body ?? {});
  }

  @Get(':projectId/milestones')
  @Roles(...ALL)
  listMilestones(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string) {
    return this.milestones.list(user, projectId);
  }

  @Post(':projectId/milestones')
  @Roles(...WRITERS)
  createMilestone(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string, @Body() body: Record<string, unknown>) {
    return this.milestones.create(user, projectId, body ?? {});
  }

  @Get(':projectId/fundings')
  @Roles(...ALL)
  listFundings(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string) {
    return this.fundings.list(user, projectId);
  }

  @Post(':projectId/fundings')
  @Roles(...ADMINS)
  createFunding(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string, @Body() body: Record<string, unknown>) {
    return this.fundings.create(user, projectId, body ?? {});
  }
}
