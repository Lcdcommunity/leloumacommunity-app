// backend/src/modules/accounts/phones.service.ts
//
// v1.0 — 🆕 Numéros de téléphone des comptes d'une association : ajout de l'indicatif aux anciens numéros
//   (avec aperçu avant application) et liste des numéros portés par plusieurs comptes.
//
import { ForbiddenException, Injectable } from '@nestjs/common';
import { AuditAction, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { digitsOf, normalizePhone } from './identifiers';
import { defaultDial, phoneOwners } from './identifiers.db';

export interface PhoneAccount {
  id: string;
  name: string;
  role: UserRole;
  email: string | null;
}

export interface PhoneAudit {
  total: number;
  toFormat: Array<PhoneAccount & { before: string; after: string }>;
  unknown: Array<PhoneAccount & { phone: string }>;
  duplicates: Array<{ phone: string; accounts: PhoneAccount[] }>;
}

@Injectable()
export class PhonesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** « Mon numéro est-il aussi sur un autre compte ? » (avertissement sur la page profil). */
  async mine(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { phone: true, associationId: true },
    });
    if (!user?.phone) return { shared: false };
    const dial = await defaultDial(this.prisma, { associationId: user.associationId, userId });
    const phone = normalizePhone(user.phone, dial) ?? user.phone;
    const owners = await phoneOwners(this.prisma, phone, { userId, associationId: user.associationId });
    return { shared: owners.length > 0 };
  }

  async report(actor: AuthUser): Promise<PhoneAudit> {
    const associationId = this.scope(actor);
    const users = await this.prisma.user.findMany({
      where: { associationId, deletedAt: null, status: { not: 'DELETED' }, phone: { not: null } },
      select: { id: true, firstName: true, lastName: true, role: true, email: true, phone: true, country: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    });

    const rows: Array<{ account: PhoneAccount; phone: string; international: string | null }> = [];
    const dials = new Map<string, string | undefined>();
    for (const user of users) {
      const phone = user.phone!.trim();
      if (!phone) continue;
      // Même pays de résidence = même indicatif : une seule lecture en base par pays.
      let dial = user.country ? dials.get(user.country) : undefined;
      if (!dial && !/^(\+|00)/.test(phone)) {
        dial = await defaultDial(this.prisma, { associationId, countries: [user.country], userId: user.id });
        if (dial && user.country) dials.set(user.country, dial);
      }
      rows.push({
        account: { id: user.id, name: `${user.firstName} ${user.lastName}`.trim(), role: user.role, email: user.email },
        phone: user.phone!,
        international: normalizePhone(phone, dial),
      });
    }

    const groups = new Map<string, typeof rows>();
    for (const row of rows) {
      const key = row.international ?? digitsOf(row.phone);
      if (key) groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    const duplicates = [...groups.entries()]
      .filter(([, list]) => list.length > 1)
      .map(([phone, list]) => ({ phone, accounts: list.map((r) => r.account) }));
    const shared = new Set(duplicates.flatMap((d) => d.accounts.map((a) => a.id)));

    return {
      total: rows.length,
      toFormat: rows
        .filter((r) => r.international && r.international !== r.phone && !shared.has(r.account.id))
        .map((r) => ({ ...r.account, before: r.phone, after: r.international! })),
      unknown: rows.filter((r) => !r.international).map((r) => ({ ...r.account, phone: r.phone })),
      duplicates,
    };
  }

  /** Applique exactement ce que montre l'aperçu ; les doublons ne sont jamais touchés. */
  async format(actor: AuthUser) {
    const associationId = this.scope(actor);
    const { toFormat } = await this.report(actor);
    let updated = 0;
    for (const row of toFormat) {
      const result = await this.prisma.user.updateMany({
        where: { id: row.id, associationId, phone: row.before },
        data: { phone: row.after },
      });
      updated += result.count;
    }
    if (updated > 0) {
      await this.audit.create({
        associationId,
        actorUserId: actor.id,
        action: AuditAction.UPDATE,
        entity: 'User',
        entityId: actor.id,
        details: { operation: 'PHONE_FORMAT', updated },
      });
    }
    return { updated };
  }

  private scope(actor: AuthUser): string {
    if (!actor.associationId) throw new ForbiddenException("Ce compte n'est rattaché à aucune association.");
    return actor.associationId;
  }
}
