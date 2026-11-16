// backend/src/modules/audit/audit.controller.ts
//
// v1.1 — 🔥 CORRIGÉ (cloisonnement par antenne) : GET /audit bornait l'ANTENNA_ADMIN avec `user.antennaId`
//   (jamais renseigné → undefined) : il lisait le journal d'audit de TOUTES les antennes (page admin/audit du
//   back-office). Périmètre désormais issu de resolveAntennaScope() (ses antennes affectées).
//
import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuditService } from './audit.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '@prisma/client';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { resolveAntennaScope } from '../../common/utils/antenna-scope.util';

@Controller('audit')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN, UserRole.ANTENNA_ADMIN) 
export class AuditController {
  constructor(private readonly service: AuditService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthUser,
    @Query('page') page: string = '1',
    @Query('pageSize') pageSize: string = '50',
    @Query('antennaId') antennaId?: string,
  ) {
    // 🔥 SÉCURITÉ : Si c'est un ANTENNA_ADMIN, on ignore l'antennaId du Query et on force la sienne
    const resolvedAntennaId = resolveAntennaScope(user, antennaId);

    return this.service.list({
      associationId: user.associationId,
      antennaId: resolvedAntennaId,
      page: Math.max(1, parseInt(page, 10)),
      pageSize: Math.min(100, parseInt(pageSize, 10))
    });
  }
}