// src/modules/notifications/notifications.service.ts
//
// v2.0 — 🔥 CORRIGÉ (notifications push) : (1) createForUser(), notifyAntennaAdmins(),
//   notifySuperAdmins() et notifySystemAdmins() — la grande majorité des
//   notifications de l'application — ne déclenchaient JAMAIS de push ; elles en
//   envoient maintenant (en arrière-plan, sans ralentir la requête ni jamais la
//   faire échouer). (2) createForUserWithPush() ne conditionne plus l'envoi à la
//   préférence `pushNotifications` : l'abonnement du navigateur fait foi (la
//   préférence n'était écrite que si le membre cliquait sur « Enregistrer »).
//   (3) notifyAntennaAdminsWithPush / notifySuperAdminsWithPush ne doublonnent
//   plus le push. (4) associationId peut être null (Grand Chef).
//
// v2.1 — 🔥 CORRIGÉ : une antenne SANS admin actif ne prévenait personne (cotisation, proposition…
//   en attente invisible). notifyAntennaAdmins() prévient alors les super admins. Exceptions : les rappels
//   de retard, et les appelants qui ont déjà prévenu le super admin (noSuperAdminFallback).
//
import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsQueryDto } from './dto/notifications-query.dto';
import { NotificationType, Prisma } from '@prisma/client';
import { PushService } from './push.service';
import { PushSubscriptionDto } from './dto/push-subscription.dto';

type NotificationListItem = {
  id: string;
  message: string;
  createdAt: string;
  isRead: boolean;
  type?: string | null;
  metadata?: unknown;
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pushService: PushService, // Injecte le PushService
  ) {}

  /**
   * Liste les notifications de l'utilisateur connecté
   * 🔥 CORRECTION : associationId maintenant nullable — un SYSTEM_ADMIN
   * (Grand Chef) n'est rattaché à aucune association, donc filtrer dessus
   * excluait systématiquement toutes ses notifications. Le filtre ne
   * s'applique désormais que si associationId est renseigné ; un
   * SYSTEM_ADMIN voit ainsi toutes les notifications qui lui sont adressées,
   * quelle que soit l'association d'origine.
   */
  async listMyNotifications(userId: string, associationId: string | null, query: NotificationsQueryDto): Promise<NotificationListItem[]> {
    const items = await this.prisma.notificationRecipient.findMany({
      where: {
        userId,
        notification: {
          ...(associationId ? { associationId } : {}),
          ...(query.type ? { type: query.type as NotificationType } : {}),
        }
      },
      orderBy: [{ notification: { createdAt: 'desc' } }],
      take: 200,
      include: { notification: true },
    });

    return items.map((item) => ({
      id: item.notification.id,
      message: item.notification.message,
      createdAt: item.notification.createdAt.toISOString(),
      isRead: !!item.readAt,
      type: item.notification.type,
      metadata: item.notification.payload,
    }));
  }

  /**
   * Marque une notification comme lue
   */
  async markAsRead(userId: string, associationId: string | null, notificationId: string): Promise<{ ok: true }> {
    const recipient = await this.prisma.notificationRecipient.findFirst({
      where: { 
        notificationId, 
        userId,
        ...(associationId ? { notification: { associationId } } : {}),
      },
    });

    if (!recipient) throw new NotFoundException('Notification introuvable.');

    await this.prisma.notificationRecipient.update({
      where: { id: recipient.id },
      data: { readAt: new Date() },
    });

    return { ok: true };
  }

  async deleteOne(userId: string, associationId: string | null, notificationId: string): Promise<{ ok: true }> {
    const recipient = await this.prisma.notificationRecipient.findFirst({
      where: {
        notificationId,
        userId,
        ...(associationId ? { notification: { associationId } } : {}),
      },
    });

    if (!recipient) throw new NotFoundException('Notification introuvable.');

    await this.prisma.notificationRecipient.delete({
      where: { id: recipient.id },
    });

    return { ok: true };
  }

  /**
   * Crée une notification pour un utilisateur spécifique
   */
  async createForUser(params: {
    associationId: string | null;
    userId: string;
    message: string;
    type?: NotificationType;
    metadata?: Prisma.InputJsonValue;
    title?: string;
  }): Promise<{ id: string }> {
    const created = await this.prisma.notification.create({
      data: {
        associationId: params.associationId,
        type: params.type || NotificationType.SYSTEM_ALERT,
        title: params.title || 'Nouvelle notification',
        message: params.message,
        payload: params.metadata || Prisma.JsonNull,
        recipients: {
          create: { userId: params.userId },
        },
      },
    });

    this.pushInBackground([params.userId], params.associationId, {
      notificationId: created.id,
      title: params.title || 'Nouvelle notification',
      body: params.message,
      type: params.type || NotificationType.SYSTEM_ALERT,
      metadata: params.metadata,
    });

    return { id: created.id };
  }

  /**
   * 🔥 AJOUT : envoie la push en arrière-plan à ceux qui sont abonnés. Ne bloque
   * pas l'appelant et ne lève jamais d'erreur (la notification in-app est déjà créée).
   */
  private pushInBackground(
    userIds: string[],
    associationId: string | null,
    n: { notificationId: string; title: string; body: string; type: NotificationType; metadata?: Prisma.InputJsonValue; pushTitle?: string },
  ): void {
    this.pushService
      .sendToUsers(userIds, associationId, {
        title: n.pushTitle || n.title,
        body: n.body,
        tag: n.notificationId,
        data: {
          notificationId: n.notificationId,
          type: n.type,
          ...((n.metadata as Record<string, unknown>) || {}),
        },
      })
      .catch((error) => this.logger.error('Erreur envoi push:', error));
  }

  /**
   * Notifie tous les administrateurs d'une antenne
   */
  async notifyAntennaAdmins(
    antennaId: string,
    associationId: string,
    message: string,
    type: NotificationType,
    metadata?: Prisma.InputJsonValue,
    pushTitle?: string,
    noSuperAdminFallback = false,
  ) {
    const assignments = await this.prisma.antennaAdminAssignment.findMany({
      where: { antennaId, associationId, isActive: true },
      select: { adminUserId: true },
    });

    if (assignments.length === 0) {
      if (!noSuperAdminFallback && type !== NotificationType.REMINDER_CONTRIBUTION_DELAY) {
        await this.notifySuperAdmins(associationId, `Antenne sans admin — ${message}`, type, pushTitle);
      }
      return;
    }

    const created = await this.prisma.notification.create({
      data: {
        associationId,
        antennaId,
        type,
        title: 'Alerte Antenne',
        message,
        payload: metadata || Prisma.JsonNull,
        recipients: {
          createMany: {
            data: assignments.map((a) => ({ userId: a.adminUserId })),
          },
        },
      },
    });

    this.pushInBackground(
      assignments.map((a) => a.adminUserId),
      associationId,
      { notificationId: created.id, title: 'Alerte Antenne', pushTitle, body: message, type, metadata },
    );
  }

  /**
   * Notifie le Super Admin (ou tous les Super Admins)
   */
  async notifySuperAdmins(associationId: string, message: string, type: NotificationType, pushTitle?: string) {
    const superAdmins = await this.prisma.user.findMany({
      where: { associationId, role: 'SUPER_ADMIN', status: 'ACTIVE' },
      select: { id: true },
    });

    if (superAdmins.length === 0) return;

    const created = await this.prisma.notification.create({
      data: {
        associationId,
        type,
        title: 'Système Global',
        message,
        recipients: {
          createMany: {
            data: superAdmins.map((sa) => ({ userId: sa.id })),
          },
        },
      },
    });

    this.pushInBackground(
      superAdmins.map((sa) => sa.id),
      associationId,
      { notificationId: created.id, title: 'Système Global', pushTitle, body: message, type },
    );
  }

  /**
   * 🔥 AJOUT : notifie tous les Grand Chef (SYSTEM_ADMIN) de la plateforme.
   * Pas d'associationId — ces notifications sont au niveau plateforme, pas
   * rattachées à une instance cliente en particulier (cohérent avec
   * `Notification.associationId` qui est optionnel dans le schema).
   */
  async notifySystemAdmins(message: string, type: NotificationType, metadata?: Prisma.InputJsonValue) {
    const systemAdmins = await this.prisma.user.findMany({
      where: { role: 'SYSTEM_ADMIN', status: 'ACTIVE' },
      select: { id: true },
    });

    if (systemAdmins.length === 0) return;

    const created = await this.prisma.notification.create({
      data: {
        type,
        title: 'Plateforme',
        message,
        payload: metadata || Prisma.JsonNull,
        recipients: {
          createMany: {
            data: systemAdmins.map((sa) => ({ userId: sa.id })),
          },
        },
      },
    });

    this.pushInBackground(
      systemAdmins.map((sa) => sa.id),
      null,
      { notificationId: created.id, title: 'Plateforme', body: message, type, metadata },
    );
  }

  /**
   * 🔥 NOUVEAU : Sauvegarde subscription push
   */
  async savePushSubscription(
    userId: string,
    associationId: string,
    dto: PushSubscriptionDto,
  ): Promise<{ success: boolean; message: string }> {
    return this.pushService.saveSubscription(userId, associationId, dto);
  }

  /**
   * 🔥 NOUVEAU : Crée une notification + envoie push si activé
   */
  async createForUserWithPush(params: {
    associationId: string | null;
    userId: string;
    message: string;
    type?: NotificationType;
    metadata?: Prisma.InputJsonValue;
    title?: string;
    pushTitle?: string;
    pushBody?: string;
  }): Promise<{ id: string; pushSent: boolean }> {
    const created = await this.prisma.notification.create({
      data: {
        associationId: params.associationId,
        type: params.type || NotificationType.SYSTEM_ALERT,
        title: params.title || 'Nouvelle notification',
        message: params.message,
        payload: params.metadata || Prisma.JsonNull,
        recipients: {
          create: { userId: params.userId },
        },
      },
    });

    let pushSent = false;
    try {
      // L'abonnement du navigateur fait foi : sans appareil abonné, sendToUser n'envoie rien.
      const result = await this.pushService.sendToUser(
        params.userId,
        params.associationId,
        {
          title: params.pushTitle || params.title || 'Notification',
          body: params.pushBody || params.message,
          tag: created.id,
          data: {
            notificationId: created.id,
            type: params.type,
            ...((params.metadata as Record<string, unknown>) || {}),
          },
        },
      );
      pushSent = result.sent > 0;
    } catch (error) {
      this.logger.error('Erreur envoi push:', error);
    }

    return { id: created.id, pushSent };
  }

  /**
   * 🔥 NOUVEAU : Notifie admins d'antenne avec push
   */
  async notifyAntennaAdminsWithPush(
    antennaId: string,
    associationId: string,
    message: string,
    type: NotificationType,
    metadata?: Prisma.InputJsonValue,
    pushTitle?: string,
  ): Promise<void> {
    // notifyAntennaAdmins envoie désormais lui-même la push (pas de doublon ici).
    await this.notifyAntennaAdmins(antennaId, associationId, message, type, metadata, pushTitle || 'Alerte Antenne');
  }

  /**
   * 🔥 NOUVEAU : Notifie Super Admins avec push
   */
  async notifySuperAdminsWithPush(
    associationId: string,
    message: string,
    type: NotificationType,
    pushTitle?: string,
  ): Promise<void> {
    // notifySuperAdmins envoie désormais lui-même la push (pas de doublon ici).
    await this.notifySuperAdmins(associationId, message, type, pushTitle || 'Alerte Système');
  }
}