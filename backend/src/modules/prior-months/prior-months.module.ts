// backend/src/modules/prior-months/prior-months.module.ts
//
// v1.0 — 🆕 Rattrapage des mois d'avant l'inscription : lecture du réglage (tout compte connecté) et
//   modification par le super admin. Clé `members.priorMonths` de AssociationSetting ; aucune migration.
//
import { Body, Controller, Get, Injectable, Module, Put, UseGuards } from '@nestjs/common';
import { AuditAction, Prisma, UserRole } from '@prisma/client';
import { IsBoolean, IsInt, Max, Min } from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '../../common/types/auth-user.type';
import { PrismaService } from '../../prisma/prisma.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { MAX_PRIOR_MONTHS } from '../../common/utils/contribution-lateness.util';
import { PRIOR_MONTHS_KEY, type PriorMonthsSettings } from './prior-months-policy';
import { readPriorMonthsSettings } from './prior-months-settings';

export class PriorMonthsDto {
  @IsBoolean()
  enabled!: boolean;

  @IsInt()
  @Min(1)
  @Max(MAX_PRIOR_MONTHS)
  maxMonths!: number;
}

@Injectable()
export class PriorMonthsService {
  constructor(private readonly prisma: PrismaService) {}

  get(associationId: string): Promise<PriorMonthsSettings> {
    return readPriorMonthsSettings(this.prisma, associationId);
  }

  async set(user: AuthUser, dto: PriorMonthsDto): Promise<PriorMonthsSettings> {
    const associationId = user.associationId;
    const settings: PriorMonthsSettings = { enabled: dto.enabled, maxMonths: dto.maxMonths };
    const value = settings as unknown as Prisma.InputJsonValue;
    await this.prisma.$transaction([
      this.prisma.associationSetting.upsert({
        where: { associationId_key: { associationId, key: PRIOR_MONTHS_KEY } },
        create: { associationId, key: PRIOR_MONTHS_KEY, value, updatedByUserId: user.id },
        update: { value, updatedByUserId: user.id },
      }),
      this.prisma.auditLog.create({
        data: {
          action: AuditAction.UPDATE,
          entity: 'AssociationSetting',
          entityId: PRIOR_MONTHS_KEY,
          details: value,
          actorUserId: user.id,
          associationId,
        },
      }),
    ]);
    return settings;
  }
}

@Controller('prior-months')
@UseGuards(JwtAuthGuard)
export class PriorMonthsController {
  constructor(private readonly service: PriorMonthsService) {}

  @Get()
  get(@CurrentUser() user: AuthUser) {
    return this.service.get(user.associationId);
  }
}

@Controller('super-admin/prior-months')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class PriorMonthsAdminController {
  constructor(private readonly service: PriorMonthsService) {}

  @Put()
  set(@CurrentUser() user: AuthUser, @Body() body: PriorMonthsDto) {
    return this.service.set(user, body);
  }
}

@Module({
  imports: [PrismaModule],
  controllers: [PriorMonthsController, PriorMonthsAdminController],
  providers: [PriorMonthsService],
})
export class PriorMonthsModule {}
