// backend/src/modules/emblem/emblem.service.ts
//
// v1.0 — 🆕 NOUVEAU : emblème PAR association (AssociationSetting `identity.emblem`, aucune nouvelle table).
//   Toutes les lectures sont filtrées par l'associationId du JWT ; l'image doit appartenir à l'association.
//
import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { AuditAction, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import type { SaveEmblemDto } from './emblem.dto';
import {
  EMBLEM_SETTING_KEY,
  FLAG_CATALOG,
  NO_EMBLEM,
  flagEmoji,
  parseEmblemConfig,
  resolveEmblem,
  type EmblemConfig,
} from './emblem-policy';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

@Injectable()
export class EmblemService {
  constructor(private readonly prisma: PrismaService) {}

  private async loadConfig(associationId: string): Promise<EmblemConfig | null> {
    const row = await this.prisma.associationSetting.findUnique({
      where: { associationId_key: { associationId, key: EMBLEM_SETTING_KEY } },
      select: { value: true },
    });
    if (!row) return null;
    const parsed = parseEmblemConfig(row.value);
    return 'config' in parsed ? parsed.config : null;
  }

  private findImage(associationId: string, fileId: string) {
    return this.prisma.fileAsset.findFirst({
      where: { id: fileId, associationId, deletedAt: null, mimeType: { in: IMAGE_TYPES }, url: { not: null } },
      select: { url: true },
    });
  }

  private async resolve(associationId: string, config: EmblemConfig | null) {
    const image =
      config?.mode === 'IMAGE' && config.imageFileId ? await this.findImage(associationId, config.imageFileId) : null;
    return resolveEmblem(config, image?.url ?? null);
  }

  /** Emblème à afficher pour l'utilisateur connecté (compte sans association → aucun). */
  async getForUser(user: AuthUser) {
    if (!user.associationId) return { emblem: NO_EMBLEM };
    return { emblem: await this.resolve(user.associationId, await this.loadConfig(user.associationId)) };
  }

  /** Écran de réglage : réglage enregistré, rendu et catalogue des drapeaux. */
  async getSettings(user: AuthUser) {
    const associationId = this.requireAssociation(user);
    const config = await this.loadConfig(associationId);
    return {
      config: config ?? { mode: 'NONE' as const },
      emblem: await this.resolve(associationId, config),
      catalog: FLAG_CATALOG.map((flag) => ({ ...flag, emoji: flagEmoji(flag.code) })),
    };
  }

  async save(user: AuthUser, dto: SaveEmblemDto) {
    const associationId = this.requireAssociation(user);
    const parsed = parseEmblemConfig({ ...dto });
    if ('error' in parsed) throw new BadRequestException(parsed.error);
    const { config } = parsed;

    if (config.mode === 'IMAGE' && !(await this.findImage(associationId, config.imageFileId as string))) {
      throw new BadRequestException('Image introuvable. Formats acceptés : PNG, JPG ou WebP.');
    }

    const value = config as unknown as Prisma.InputJsonValue;
    await this.prisma.$transaction([
      this.prisma.associationSetting.upsert({
        where: { associationId_key: { associationId, key: EMBLEM_SETTING_KEY } },
        create: {
          associationId,
          key: EMBLEM_SETTING_KEY,
          value,
          description: 'Emblème affiché (carte de membre, profil, menu)',
          updatedByUserId: user.id,
        },
        update: { value, updatedByUserId: user.id },
      }),
      this.prisma.auditLog.create({
        data: {
          action: AuditAction.UPDATE,
          entity: 'Emblem',
          entityId: associationId,
          details: value,
          actorUserId: user.id,
          associationId,
        },
      }),
    ]);
    return this.getSettings(user);
  }

  private requireAssociation(user: AuthUser): string {
    if (!user.associationId) throw new ForbiddenException('Aucune association rattachée à ce compte.');
    return user.associationId;
  }
}
