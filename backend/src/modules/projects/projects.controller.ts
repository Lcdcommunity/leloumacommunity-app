// backend/src/modules/projects/projects.controller.ts
//
// v1.1 — 🔥 CORRIGÉ (cloisonnement par antenne) : `user.antennaId` n'était jamais renseigné par JwtStrategy
//   (undefined). Conséquences corrigées ici :
//     • GET /projects : un ANTENNA_ADMIN voyait les projets/brouillons de toutes les antennes, et un MEMBER
//       pouvait lire ceux d'une autre antenne via ?antennaId= → périmètre issu de resolveAntennaScope() ;
//     • POST /projects/proposal : la proposition était créée sans antenne et aucun admin d'antenne n'était
//       notifié → antenne du membre (adhésion approuvée) ; refus 403 s'il n'en a aucune ;
//     • POST /projects : un ANTENNA_ADMIN pouvait créer un projet pour n'importe quelle antenne (body.antennaId
//       non contrôlé) → l'antenne doit faire partie de ses affectations (valeur par défaut : la sienne) ;
//     • PATCH proposal/:id/approve|reject : un ANTENNA_ADMIN pouvait traiter les propositions d'une autre
//       antenne → refusé (404) hors de son périmètre.
//
import { Controller, Get, Post, Patch, Delete, Body, Query, Param, UseGuards, ForbiddenException } from '@nestjs/common';
import { ProjectsService } from './projects.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole, ProjectStatus } from '@prisma/client';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { resolveAntennaScope } from '../../common/utils/antenna-scope.util';

@Controller('projects')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProjectsController {
  constructor(private readonly service: ProjectsService) {}

  /** ANTENNA_ADMIN : ses antennes (liste, éventuellement vide) ; autres rôles : pas de borne. */
  private adminScope(user: AuthUser): string[] | undefined {
    return user.role === UserRole.ANTENNA_ADMIN ? (user.antennaIds ?? []) : undefined;
  }

  @Get()
  // 🔥 AJOUT CHIRURGICAL : Le rôle SYSTEM_ADMIN est maintenant autorisé à lister les projets
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN, UserRole.ANTENNA_ADMIN, UserRole.MEMBER)
  list(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.service.listProjects({
      associationId: user.associationId,
      antennaId: resolveAntennaScope(user, query.antennaId),
      q: query.q,
      status: query.status as ProjectStatus,
      page: Number(query.page) || 1,
      pageSize: Number(query.pageSize) || 20,
    });
  }

  @Post('proposal')
  @Roles(UserRole.MEMBER)
  submitProposal(@CurrentUser() user: AuthUser, @Body() body: any) {
    if (!user.antennaId) {
      throw new ForbiddenException("Votre adhésion n'est rattachée à aucune antenne active.");
    }
    return this.service.submitProposal(user.id, user.associationId, user.antennaId, body);
  }

  @Patch('proposal/:id/approve')
  // 🔥 AJOUT CHIRURGICAL : SYSTEM_ADMIN autorisé à approuver
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN, UserRole.ANTENNA_ADMIN)
  approve(@Param('id') id: string, @CurrentUser() user: AuthUser, @Body('comment') comment: string) {
    return this.service.approveProposal(id, user.associationId, user.id, comment, this.adminScope(user));
  }

  @Patch('proposal/:id/reject')
  // 🔥 AJOUT CHIRURGICAL : SYSTEM_ADMIN autorisé à rejeter
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN, UserRole.ANTENNA_ADMIN)
  reject(@Param('id') id: string, @CurrentUser() user: AuthUser, @Body('comment') comment: string) {
    return this.service.rejectProposal(id, user.associationId, user.id, comment, this.adminScope(user));
  }

  @Post()
  // 🔥 AJOUT CHIRURGICAL : SYSTEM_ADMIN autorisé à créer directement un projet
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN, UserRole.ANTENNA_ADMIN)
  create(@CurrentUser() user: AuthUser, @Body() body: any) {
    let antennaId: string | null | undefined = body.antennaId || user.antennaId;
    if (user.role === UserRole.ANTENNA_ADMIN) {
      // un admin d'antenne ne crée que dans ses propres antennes
      if (body.antennaId && !(user.antennaIds ?? []).includes(body.antennaId)) {
        throw new ForbiddenException("Cette antenne ne fait pas partie de vos antennes.");
      }
      antennaId = body.antennaId || user.antennaId;
    }
    return this.service.createProject(user.id, user.associationId, antennaId as string, body);
  }

  @Delete(':id')
  // 🔥 AJOUT CHIRURGICAL : SYSTEM_ADMIN autorisé à supprimer un projet
  @Roles(UserRole.SYSTEM_ADMIN, UserRole.SUPER_ADMIN)
  delete(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.service.deleteProject(id, user.associationId);
  }
}