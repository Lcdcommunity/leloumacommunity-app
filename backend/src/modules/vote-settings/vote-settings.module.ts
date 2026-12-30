// backend/src/modules/vote-settings/vote-settings.module.ts
//
// v1.1 — élections : troisième choix « à l'annonce » (`AFTER_ANNOUNCE`), qui devient le défaut.
//
// v1.0 — 🆕 Réglage « résultats visibles en direct ou à la clôture » (élections et votes de projet).
//   Il écrit les clés déjà lues par les deux systèmes de vote ; aucune migration.
//
import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Param, Put, UseGuards } from '@nestjs/common';
import { AuditAction, Prisma, UserRole } from '@prisma/client';
import { IsIn } from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '../../common/types/auth-user.type';
import { PrismaService } from '../../prisma/prisma.service';
import { PrismaModule } from '../../prisma/prisma.module';

type Mode = 'LIVE' | 'AFTER_CLOSE' | 'AFTER_ANNOUNCE';

export class VoteVisibilityDto {
  @IsIn(['LIVE', 'AFTER_CLOSE', 'AFTER_ANNOUNCE'])
  mode!: Mode;
}

/** Élections : {"mode":…}. Votes de projet : champ `resultsVisibility` parmi d'autres réglages, à conserver. */
const SCOPES = {
  elections: { key: 'elections.resultsVisibility', field: 'mode' },
  projects: { key: 'projects.memberVote', field: 'resultsVisibility' },
} as const;

function scopeOf(scope: string) {
  const found = SCOPES[scope as keyof typeof SCOPES];
  if (!found) throw new NotFoundException('Réglage inconnu.');
  return found;
}

@Injectable()
export class VoteSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  private async read(associationId: string, key: string): Promise<Record<string, unknown>> {
    const row = await this.prisma.associationSetting.findUnique({ where: { associationId_key: { associationId, key } } });
    const value = row?.value;
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  }

  async get(associationId: string, scope: string): Promise<{ mode: Mode }> {
    const { key, field } = scopeOf(scope);
    const stored = (await this.read(associationId, key))[field];
    if (stored === 'LIVE' || stored === 'AFTER_CLOSE') return { mode: stored };
    // Élections : masqués jusqu'à l'annonce par défaut. Votes de projet : en direct (pas d'annonce).
    return { mode: scope === 'elections' ? 'AFTER_ANNOUNCE' : 'LIVE' };
  }

  async set(user: AuthUser, scope: string, mode: Mode): Promise<{ mode: Mode }> {
    const { key, field } = scopeOf(scope);
    if (mode === 'AFTER_ANNOUNCE' && scope !== 'elections') {
      throw new BadRequestException('Ce choix ne concerne que les élections.');
    }
    const associationId = user.associationId;
    const value = { ...(await this.read(associationId, key)), [field]: mode } as Prisma.InputJsonValue;
    await this.prisma.$transaction([
      this.prisma.associationSetting.upsert({
        where: { associationId_key: { associationId, key } },
        create: { associationId, key, value, updatedByUserId: user.id },
        update: { value, updatedByUserId: user.id },
      }),
      this.prisma.auditLog.create({
        data: {
          action: AuditAction.UPDATE,
          entity: 'AssociationSetting',
          entityId: key,
          details: { [field]: mode },
          actorUserId: user.id,
          associationId,
        },
      }),
    ]);
    return { mode };
  }
}

@Controller('super-admin/vote-settings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class VoteSettingsController {
  constructor(private readonly service: VoteSettingsService) {}

  @Get(':scope')
  get(@CurrentUser() user: AuthUser, @Param('scope') scope: string) {
    return this.service.get(user.associationId, scope);
  }

  @Put(':scope')
  set(@CurrentUser() user: AuthUser, @Param('scope') scope: string, @Body() body: VoteVisibilityDto) {
    return this.service.set(user, scope, body.mode);
  }
}

@Module({
  imports: [PrismaModule],
  controllers: [VoteSettingsController],
  providers: [VoteSettingsService],
})
export class VoteSettingsModule {}
