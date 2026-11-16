// backend/src/modules/project-tracking/project-tracking.controller.ts
//
// v1.1 — 🔥 CORRIGÉ : 3 routes de téléchargement ajoutées (lecture seule, même périmètre que la consultation) :
//     GET /project-tracking/records/:id/pdf                   fiche imprimable (remplie)
//     GET /project-tracking/projects/:projectId/blank-pdf     fiche vierge à imprimer et remplir à la main
//     GET /project-tracking/projects/:projectId/export.xlsx   export Excel (?antennaId= pour restreindre)
//
// v1.0 — 🆕 NOUVEAU : routes du suivi de projet (préfixe global /api).
//   LECTURE (MEMBER, ANTENNA_ADMIN, SUPER_ADMIN — périmètre appliqué par le service) :
//     GET    /project-tracking/overview
//     GET    /project-tracking/projects/:projectId
//     GET    /project-tracking/projects/:projectId/records
//     GET    /project-tracking/records/:id
//   SAISIE (MEMBER uniquement) :
//     POST   /project-tracking/projects/:projectId/records
//     PATCH  /project-tracking/records/:id
//     PUT    /project-tracking/records/:id/entries/:checkpointKey
//     DELETE /project-tracking/records/:id
//   CONFIGURATION (SUPER_ADMIN uniquement) :
//     GET    /project-tracking/templates            POST  /project-tracking/templates
//     PATCH  /project-tracking/templates/:id
//     GET    /project-tracking/available-projects
//     POST   /project-tracking/projects/:projectId/follow-up        (activer)
//     PATCH  /project-tracking/projects/:projectId/follow-up        ({ isActive })
//     DELETE /project-tracking/projects/:projectId/follow-up        (si aucune fiche)
//
import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { ProjectTrackingService } from './project-tracking.service';
import { renderFollowUpPdf } from './follow-up-pdf';
import { buildProjectWorkbook } from './follow-up-export';

/** Nom de fichier sûr pour Content-Disposition (ASCII, sans séparateurs). */
function safeFileName(base: string, ext: string): string {
  const slug = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'suivi'}.${ext}`;
}

function sendFile(res: Response, buf: Buffer, contentType: string, fileName: string) {
  res.set({
    'Content-Type': contentType,
    'Content-Disposition': `attachment; filename="${fileName}"`,
    'Content-Length': buf.length,
    'Cache-Control': 'private, no-store',
  });
  res.end(buf);
}

@Controller('project-tracking')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProjectTrackingController {
  constructor(private readonly service: ProjectTrackingService) {}

  // ── Lecture ────────────────────────────────────────────────────────────────

  @Get('overview')
  @Roles(UserRole.MEMBER, UserRole.ANTENNA_ADMIN, UserRole.SUPER_ADMIN)
  overview(@CurrentUser() user: AuthUser) {
    return this.service.overview(user);
  }

  @Get('projects/:projectId')
  @Roles(UserRole.MEMBER, UserRole.ANTENNA_ADMIN, UserRole.SUPER_ADMIN)
  projectDetail(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string) {
    return this.service.projectDetail(user, projectId);
  }

  @Get('projects/:projectId/records')
  @Roles(UserRole.MEMBER, UserRole.ANTENNA_ADMIN, UserRole.SUPER_ADMIN)
  listRecords(
    @CurrentUser() user: AuthUser,
    @Param('projectId') projectId: string,
    @Query() query: Record<string, unknown>,
  ) {
    return this.service.listRecords(user, projectId, query);
  }

  @Get('records/:id')
  @Roles(UserRole.MEMBER, UserRole.ANTENNA_ADMIN, UserRole.SUPER_ADMIN)
  getRecord(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.getRecord(user, id);
  }

  // ── Téléchargements (PDF / Excel) ─────────────────────────────────────────

  @Get('records/:id/pdf')
  @Roles(UserRole.MEMBER, UserRole.ANTENNA_ADMIN, UserRole.SUPER_ADMIN)
  async recordPdf(@CurrentUser() user: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const { record, associationName } = await this.service.recordForExport(user, id);
    const buf = await renderFollowUpPdf({
      associationName,
      projectTitle: record.followUp.projectTitle,
      followUpName: record.followUp.name,
      subjectLabel: record.followUp.subjectLabel,
      config: record.followUp.config,
      antennaName: record.antenna?.name ?? null,
      referenceDate: record.referenceDate,
      info: record.info,
      status: record.status,
      timeline: record.timeline as any,
    });
    this.service.logExport(user, 'pdf-fiche', id);
    sendFile(res, buf, 'application/pdf', safeFileName(`fiche-${record.followUp.subjectLabel}-${id.slice(-6)}`, 'pdf'));
  }

  @Get('projects/:projectId/blank-pdf')
  @Roles(UserRole.MEMBER, UserRole.ANTENNA_ADMIN, UserRole.SUPER_ADMIN)
  async blankPdf(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string, @Res() res: Response) {
    const d = await this.service.blankSheetForExport(user, projectId);
    const buf = await renderFollowUpPdf({ ...d, blank: true });
    this.service.logExport(user, 'pdf-vierge', projectId);
    sendFile(res, buf, 'application/pdf', safeFileName(`fiche-vierge-${d.followUpName}`, 'pdf'));
  }

  @Get('projects/:projectId/export.xlsx')
  @Roles(UserRole.MEMBER, UserRole.ANTENNA_ADMIN, UserRole.SUPER_ADMIN)
  async exportXlsx(
    @CurrentUser() user: AuthUser,
    @Param('projectId') projectId: string,
    @Query('antennaId') antennaId: string | undefined,
    @Res() res: Response,
  ) {
    const d = await this.service.projectForExport(user, projectId, typeof antennaId === 'string' && antennaId ? antennaId : undefined);
    const buf = buildProjectWorkbook({
      associationName: d.associationName,
      projectTitle: d.fu.project.title,
      followUpName: d.fu.name,
      subjectLabel: d.fu.subjectLabel,
      config: d.config,
      records: d.records,
    });
    this.service.logExport(user, 'xlsx', projectId, d.records.length);
    sendFile(
      res,
      buf,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      safeFileName(`suivi-${d.fu.name}-${new Date().toISOString().slice(0, 10)}`, 'xlsx'),
    );
  }

  // ── Saisie (membres) ───────────────────────────────────────────────────────

  @Post('projects/:projectId/records')
  @Roles(UserRole.MEMBER)
  createRecord(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string, @Body() body: any) {
    return this.service.createRecord(user, projectId, body);
  }

  @Patch('records/:id')
  @Roles(UserRole.MEMBER)
  updateRecord(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.updateRecord(user, id, body);
  }

  @Put('records/:id/entries/:checkpointKey')
  @Roles(UserRole.MEMBER)
  upsertEntry(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('checkpointKey') checkpointKey: string,
    @Body() body: any,
  ) {
    return this.service.upsertEntry(user, id, checkpointKey, body);
  }

  @Delete('records/:id')
  @Roles(UserRole.MEMBER)
  deleteRecord(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.deleteRecord(user, id);
  }

  // ── Configuration (super admin) ────────────────────────────────────────────

  @Get('templates')
  @Roles(UserRole.SUPER_ADMIN)
  listTemplates(@CurrentUser() user: AuthUser) {
    return this.service.listTemplates(user);
  }

  @Post('templates')
  @Roles(UserRole.SUPER_ADMIN)
  createTemplate(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.createTemplate(user, body);
  }

  @Patch('templates/:id')
  @Roles(UserRole.SUPER_ADMIN)
  updateTemplate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.updateTemplate(user, id, body);
  }

  @Get('available-projects')
  @Roles(UserRole.SUPER_ADMIN)
  availableProjects(@CurrentUser() user: AuthUser) {
    return this.service.availableProjects(user);
  }

  @Post('projects/:projectId/follow-up')
  @Roles(UserRole.SUPER_ADMIN)
  activate(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string, @Body() body: any) {
    return this.service.activate(user, projectId, body);
  }

  @Patch('projects/:projectId/follow-up')
  @Roles(UserRole.SUPER_ADMIN)
  setActive(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string, @Body('isActive') isActive: unknown) {
    return this.service.setFollowUpActive(user, projectId, isActive);
  }

  @Delete('projects/:projectId/follow-up')
  @Roles(UserRole.SUPER_ADMIN)
  removeFollowUp(@CurrentUser() user: AuthUser, @Param('projectId') projectId: string) {
    return this.service.removeFollowUp(user, projectId);
  }
}
