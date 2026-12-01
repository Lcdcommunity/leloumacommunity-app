// backend/src/modules/form-lists/form-lists.service.ts
//
// v1.0 — 🆕 NOUVEAU : listes déroulantes des formulaires, PAR association.
//   Stockage : AssociationSetting, une ligne par liste (clé `formLists.<code>`) — aucune nouvelle table.
//   Les fiches membres gardent du TEXTE : retirer une valeur d'une liste ne modifie jamais une fiche ; seul le
//   renommage explicite met à jour les fiches, dans la même transaction que la liste.
//   Toutes les requêtes sont filtrées par l'associationId du JWT.
//
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditAction, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { normalizeDomain } from '../../common/utils/domain.util';
import type { ReplaceFormListValueDto, SaveFormListDto } from './form-lists.dto';
import {
  LIST_CODES,
  MAX_LABEL_LENGTH,
  cleanValue,
  defaultItems,
  isListCode,
  isReservedOther,
  renameInItems,
  renameVillageParent,
  resolveList,
  sanitizeItems,
  settingKey,
  type ListCode,
  type ListConfig,
  type ResolvedList,
} from './form-lists-policy';

type Db = PrismaService | Prisma.TransactionClient;
type Lists = Record<ListCode, ResolvedList>;
type UserColumn = 'originSubPrefecture' | 'originVillage' | 'function' | 'professionalStatus' | 'country' | 'countryOfBirth';

export interface UsageEntry {
  value: string;
  count: number;
  inList: boolean;
  /** Villages : commune la plus fréquente parmi les fiches qui portent ce village. */
  parent?: string;
}

/** Colonnes des fiches alimentées par chaque liste. */
const USER_COLUMNS: Record<ListCode, UserColumn[]> = {
  originCommune: ['originSubPrefecture'],
  originVillage: ['originVillage'],
  associationRole: ['function'],
  profession: ['professionalStatus'],
  country: ['country', 'countryOfBirth'],
};

@Injectable()
export class FormListsService {
  constructor(private readonly prisma: PrismaService) {}

  private async loadLists(db: Db, associationId: string): Promise<Lists> {
    const [rows, association] = await Promise.all([
      db.associationSetting.findMany({
        where: { associationId, key: { in: LIST_CODES.map(settingKey) } },
        select: { key: true, value: true },
      }),
      db.association.findUnique({ where: { id: associationId }, select: { originLocalities: true } }),
    ]);
    const stored = new Map(rows.map((row) => [row.key, row.value as unknown]));
    return Object.fromEntries(
      LIST_CODES.map((code) => [code, resolveList(code, stored.get(settingKey(code)), association?.originLocalities ?? [])]),
    ) as Lists;
  }

  private emptyLists(): Lists {
    return Object.fromEntries(
      LIST_CODES.map((code) => [code, { code, items: defaultItems(code), label: null, allowOther: true, customized: false }]),
    ) as Lists;
  }

  /* ───────────────────────── Lecture ───────────────────────── */

  async getForUser(user: AuthUser) {
    if (!user.associationId) return { lists: this.emptyLists() };
    return { lists: await this.loadLists(this.prisma, user.associationId) };
  }

  /** Page publique d'inscription : uniquement la liste des pays. */
  async getPublic(domain?: string, code?: string) {
    const cleanDomain = normalizeDomain(domain);
    const cleanCode = typeof code === 'string' && code.trim() ? code.trim().slice(0, 60) : undefined;
    const association =
      cleanDomain || cleanCode
        ? await this.prisma.association.findFirst({
            where: {
              isActive: true,
              OR: [
                ...(cleanDomain ? [{ domainName: cleanDomain }] : []),
                ...(cleanCode ? [{ code: cleanCode }] : []),
              ],
            },
            select: { id: true },
          })
        : null;
    const lists = association ? await this.loadLists(this.prisma, association.id) : this.emptyLists();
    return { lists: { country: lists.country } };
  }

  /* ───────────────────────── Administration ───────────────────────── */

  private requireAssociation(user: AuthUser): string {
    if (!user.associationId) throw new ForbiddenException('Aucune association rattachée à ce compte.');
    return user.associationId;
  }

  private requireCode(code: string): ListCode {
    if (!isListCode(code)) throw new NotFoundException('Liste inconnue.');
    return code;
  }

  private async countValues(associationId: string, column: UserColumn) {
    const groupBy = this.prisma.user.groupBy as unknown as (args: unknown) => Promise<Array<Record<string, any>>>;
    const rows = await groupBy.call(this.prisma.user, {
      by: [column],
      where: { associationId, deletedAt: null, [column]: { not: null } },
      _count: { _all: true },
    });
    return rows.map((row) => ({ value: String(row[column] ?? ''), count: Number(row._count?._all ?? 0) }));
  }

  private async villageParents(associationId: string): Promise<Map<string, string>> {
    const rows = await this.prisma.user.groupBy({
      by: ['originVillage', 'originSubPrefecture'],
      where: { associationId, deletedAt: null, originVillage: { not: null }, originSubPrefecture: { not: null } },
      _count: { _all: true },
    });
    const best = new Map<string, { parent: string; count: number }>();
    for (const row of rows) {
      const village = row.originVillage as string;
      const count = row._count._all;
      if (!row.originSubPrefecture || count <= (best.get(village)?.count ?? 0)) continue;
      best.set(village, { parent: row.originSubPrefecture, count });
    }
    return new Map(Array.from(best, ([village, entry]) => [village, entry.parent]));
  }

  private async usageFor(associationId: string, list: ResolvedList): Promise<UsageEntry[]> {
    const counts = new Map<string, number>();
    const groups = await Promise.all(USER_COLUMNS[list.code].map((column) => this.countValues(associationId, column)));
    for (const row of groups.flat()) {
      if (!row.value.trim() || isReservedOther(row.value)) continue;
      counts.set(row.value, (counts.get(row.value) ?? 0) + row.count);
    }
    const known = new Set(list.items.map((item) => item.value));
    const parents = list.code === 'originVillage' ? await this.villageParents(associationId) : undefined;
    return Array.from(counts, ([value, count]) => {
      const parent = parents?.get(value);
      return { value, count, inList: known.has(value), ...(parent ? { parent } : {}) };
    }).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'fr'));
  }

  async getOverview(user: AuthUser) {
    const associationId = this.requireAssociation(user);
    const lists = await this.loadLists(this.prisma, associationId);
    const usages = await Promise.all(LIST_CODES.map((code) => this.usageFor(associationId, lists[code])));
    const usage = Object.fromEntries(LIST_CODES.map((code, index) => [code, usages[index]])) as Record<ListCode, UsageEntry[]>;
    return { lists, usage };
  }

  private async store(tx: Prisma.TransactionClient, user: AuthUser, code: ListCode, config: ListConfig) {
    const associationId = user.associationId;
    const value = { items: config.items, label: config.label, allowOther: config.allowOther } as unknown as Prisma.InputJsonValue;
    await tx.associationSetting.upsert({
      where: { associationId_key: { associationId, key: settingKey(code) } },
      create: {
        associationId,
        key: settingKey(code),
        value,
        description: `Liste des formulaires : ${code}`,
        updatedByUserId: user.id,
      },
      update: { value, updatedByUserId: user.id },
    });
    if (code === 'originCommune') {
      // L'ancien champ (et sa route publique) restent alignés sur la nouvelle liste.
      await tx.association.update({
        where: { id: associationId },
        data: { originLocalities: config.items.map((item) => item.value) },
      });
    }
  }

  async save(user: AuthUser, rawCode: string, dto: SaveFormListDto) {
    const associationId = this.requireAssociation(user);
    const code = this.requireCode(rawCode);
    const config: ListConfig = {
      items: sanitizeItems(code, dto.items),
      label: cleanValue(dto.label, MAX_LABEL_LENGTH) || null,
      allowOther: dto.allowOther,
    };

    await this.prisma.$transaction(async (tx) => {
      await this.store(tx, user, code, config);
      await tx.auditLog.create({
        data: {
          action: AuditAction.UPDATE,
          entity: 'FormList',
          entityId: code,
          details: { items: config.items.length, label: config.label, allowOther: config.allowOther },
          actorUserId: user.id,
          associationId,
        },
      });
    });
    return this.getOverview(user);
  }

  /** Renomme (ou fusionne) une valeur : dans la liste ET sur toutes les fiches de l'association. */
  async replaceValue(user: AuthUser, rawCode: string, dto: ReplaceFormListValueDto) {
    const associationId = this.requireAssociation(user);
    const code = this.requireCode(rawCode);
    const from = dto.from;
    const to = cleanValue(dto.to);
    if (!to) throw new BadRequestException('La nouvelle valeur est vide.');
    if (isReservedOther(to)) {
      throw new BadRequestException('« Autre » est réservé à la saisie libre : choisissez un autre nom.');
    }
    if (from === to) return { ...(await this.getOverview(user)), updated: 0 };

    const updated = await this.prisma.$transaction(
      async (tx) => {
        const lists = await this.loadLists(tx, associationId);
        const list = lists[code];

        // Deux villages homonymes dans des communes différentes : on ne touche qu'à celui de la commune visée.
        const homonyms = code === 'originVillage' && list.items.filter((item) => item.value === from).length > 1;
        const parent = homonyms ? (dto.parent ?? '') : undefined;

        let touched = 0;
        for (const column of USER_COLUMNS[code]) {
          const result = await tx.user.updateMany({
            where: {
              associationId,
              [column]: from,
              ...(parent !== undefined ? { originSubPrefecture: parent || null } : {}),
            } as Prisma.UserWhereInput,
            data: { [column]: to } as Prisma.UserUpdateManyMutationInput,
          });
          touched += result.count;
        }

        if (code === 'country') {
          await tx.antenna.updateMany({ where: { associationId, country: from }, data: { country: to } });
        }

        const items = renameInItems(code, list.items, from, to, parent);
        if (items !== list.items) await this.store(tx, user, code, { ...list, items });

        if (code === 'originCommune') {
          const villages = renameVillageParent(lists.originVillage.items, from, to);
          if (villages !== lists.originVillage.items) {
            await this.store(tx, user, 'originVillage', { ...lists.originVillage, items: villages });
          }
        }

        await tx.auditLog.create({
          data: {
            action: AuditAction.UPDATE,
            entity: 'FormList',
            entityId: code,
            details: { from, to, updatedRecords: touched },
            actorUserId: user.id,
            associationId,
          },
        });
        return touched;
      },
      { timeout: 20_000 },
    );

    return { ...(await this.getOverview(user)), updated };
  }
}
