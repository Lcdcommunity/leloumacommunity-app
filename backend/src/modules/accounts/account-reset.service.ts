// backend/src/modules/accounts/account-reset.service.ts
//
// v1.1 — 🔥 CORRIGÉ (demande du propriétaire) : les admins d'antenne et le super admin réinitialisent aussi les
//   comptes AVEC e-mail, que l'e-mail ou le téléphone soit vérifié ou non. Contrepartie : le membre est prévenu
//   (notification + e-mail avec le nom de l'administrateur), pour qu'aucune réinitialisation ne passe inaperçue.
//
// v1.0 — 🆕 Mot de passe PROVISOIRE donné par un administrateur.
//
//   • SUPER_ADMIN : membres et admins d'antenne de SON association.
//   • ANTENNA_ADMIN : uniquement les MEMBRES de ses antennes.
//   • SYSTEM_ADMIN : membres, admins et super admins.
//   • Jamais soi-même ni le Grand Chef. Le mot de passe n'est montré qu'une fois, expire au bout de 72 h et doit
//     être remplacé à la première connexion (aucune session n'est ouverte avec lui). Action tracée dans l'audit.
//   • Une association peut réserver les comptes avec e-mail au « Mot de passe oublié » :
//     AssociationSetting `accounts.adminPasswordReset` = {"allowWithEmail": false}.
//
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditAction, NotificationType, UserRole, UserStatus } from '@prisma/client';
import { randomInt } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthMailerService } from '../auth/auth.mailer.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthUser } from '../../common/decorators/current-user.decorator';

const TEMP_PASSWORD_TTL_MS = 72 * 60 * 60 * 1000;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans 0/O, 1/I/L

export function generateTemporaryPassword(): string {
  const block = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return `${block()}-${block()}`;
}

@Injectable()
export class AccountResetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly mailer: AuthMailerService,
  ) {}

  private async allowWithEmail(associationId: string): Promise<boolean> {
    const row = await this.prisma.associationSetting.findFirst({
      where: { associationId, key: 'accounts.adminPasswordReset' },
    });
    const value = (row as unknown as { value?: unknown })?.value;
    try {
      const parsed = typeof value === 'string' ? JSON.parse(value) : value;
      return (parsed as { allowWithEmail?: boolean })?.allowWithEmail !== false;
    } catch {
      return true;
    }
  }

  async createTemporaryPassword(actor: AuthUser, targetId: string) {
    if (actor.id === targetId) {
      throw new BadRequestException('Utilisez « Paramètres » pour changer votre propre mot de passe.');
    }

    const target = await this.prisma.user.findFirst({
      where: {
        id: targetId,
        deletedAt: null,
        ...(actor.role === UserRole.SYSTEM_ADMIN ? {} : { associationId: actor.associationId }),
      },
      select: {
        id: true, role: true, status: true, email: true, phone: true,
        firstName: true, lastName: true, associationId: true,
      },
    });
    if (!target) throw new NotFoundException('Compte introuvable.');
    if (target.status === UserStatus.DELETED || target.status === UserStatus.REJECTED) {
      throw new BadRequestException('Ce compte est supprimé ou refusé.');
    }

    const allowedRoles: UserRole[] =
      actor.role === UserRole.SYSTEM_ADMIN
        ? [UserRole.MEMBER, UserRole.ANTENNA_ADMIN, UserRole.SUPER_ADMIN]
        : actor.role === UserRole.SUPER_ADMIN
          ? [UserRole.MEMBER, UserRole.ANTENNA_ADMIN]
          : [UserRole.MEMBER];
    if (!allowedRoles.includes(target.role)) {
      throw new ForbiddenException("Vous n'avez pas le droit de réinitialiser le mot de passe de ce compte.");
    }

    if (actor.role === UserRole.ANTENNA_ADMIN) {
      const antennaIds = actor.antennaIds ?? [];
      const inScope = await this.prisma.membership.findFirst({
        where: { userId: target.id, antennaId: { in: antennaIds }, leftAt: null },
        select: { id: true },
      });
      if (!inScope) throw new NotFoundException('Compte introuvable.');
    }

    if (target.email && actor.role !== UserRole.SYSTEM_ADMIN && !(await this.allowWithEmail(target.associationId!))) {
      throw new BadRequestException(
        'Ce membre a une adresse e-mail : il peut utiliser « Mot de passe oublié » sur la page de connexion.',
      );
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    const expiresAt = new Date(Date.now() + TEMP_PASSWORD_TTL_MS);
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: target.id }, data: { passwordHash, tempPasswordExpiresAt: expiresAt } }),
      this.prisma.refreshTokenSession.updateMany({ where: { userId: target.id, revokedAt: null }, data: { revokedAt: now } }),
      this.prisma.passwordResetToken.updateMany({ where: { userId: target.id, usedAt: null }, data: { usedAt: now } }),
      this.prisma.userSecuritySetting.updateMany({
        where: { userId: target.id },
        data: { failedLoginCount: 0, lockedUntil: null, lastFailedLoginAt: null },
      }),
      this.prisma.auditLog.create({
        data: {
          action: AuditAction.PASSWORD_RESET_SUCCESS,
          entity: 'User',
          entityId: target.id,
          details: { by: 'admin', temporary: true },
          actorUserId: actor.id,
          targetUserId: target.id,
          associationId: target.associationId,
        },
      }),
    ]);

    const admin = await this.prisma.user.findUnique({ where: { id: actor.id }, select: { firstName: true, lastName: true } });
    const adminName = [admin?.firstName, admin?.lastName].filter(Boolean).join(' ') || 'Un administrateur';

    // Sans attendre : un SMTP lent ne doit pas retarder l'administrateur.
    if (target.email) {
      const association = target.associationId
        ? await this.prisma.association.findUnique({ where: { id: target.associationId }, select: { name: true } })
        : null;
      void this.mailer
        .sendAdminResetNotice({ to: target.email, firstName: target.firstName, adminName, appName: association?.name })
        .catch(() => undefined);
    }

    await this.notifications
      .createForUser({
        associationId: target.associationId,
        userId: target.id,
        type: NotificationType.SYSTEM_ALERT,
        title: 'Sécurité du compte',
        message: `${adminName} vous a donné un mot de passe provisoire. Si vous n'avez rien demandé, prévenez le bureau.`,
      })
      .catch(() => undefined);

    return {
      temporaryPassword,
      expiresAt: expiresAt.toISOString(),
      member: {
        firstName: target.firstName,
        lastName: target.lastName,
        phone: target.phone,
        identifier: target.email ?? target.phone,
      },
    };
  }
}
