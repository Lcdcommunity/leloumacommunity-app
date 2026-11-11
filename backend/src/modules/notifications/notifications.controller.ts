//backend/src/modules/notifications/notifications.controller.ts
//
// v1.1 — 🔥 CORRIGÉ (sécurité) : POST /notifications/dispatch n'avait AUCUN
//   contrôle de rôle (seulement JwtAuthGuard) : n'importe quel MEMBRE pouvait
//   diffuser une notification (in-app + push « SYSTEM_ALERT ») à tous les
//   membres d'une antenne ou à des membres précis de son association — une
//   alerte d'apparence officielle, donc exploitable pour de l'hameçonnage.
//   Réservé désormais à ANTENNA_ADMIN / SUPER_ADMIN / SYSTEM_ADMIN
//   (RolesGuard + @Roles). Le corps passe par un DTO validé
//   (dto/dispatch-notification.dto.ts) : tailles bornées, `channels` obligatoire.
//   Corrigé aussi : un admin d'antenne qui visait UNE antenne (targetId)
//   écrivait en réalité à TOUTES les siennes ; targetId est maintenant respecté
//   (403 s'il ne la gère pas). Super admin sans targetId en mode ANTENNA → 400
//   (avant : erreur Prisma 500). Les canaux e-mail/SMS ne sont pas traités ici
//   (page Communications) : la réponse le précise au lieu d'annoncer un envoi
//   complet. POST /notifications/test-push limité à 3 appels/minute.
//
// (ancien en-tête) Import — ajoute Delete
import { Controller, Get, Param, Patch, Delete, Post, Query, UseGuards, Body, ForbiddenException, BadRequestException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { NotificationsService } from './notifications.service';
import { PushService } from './push.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { NotificationsQueryDto } from './dto/notifications-query.dto';
import { DispatchNotificationDto } from './dto/dispatch-notification.dto';
import { NotificationType, UserRole } from '@prisma/client';

@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(
    private readonly service: NotificationsService,
    private readonly pushService: PushService,
  ) {}

  @Get()
  listMine(@CurrentUser() user: AuthUser, @Query() query: NotificationsQueryDto) {
    return this.service.listMyNotifications(user.id, user.associationId, query);
  }

  @Patch(':id/read')
  markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.markAsRead(user.id, user.associationId, id);
  }

  @Delete(':id')
  deleteOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.deleteOne(user.id, user.associationId, id);
  }

  @Post('test-push')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async testPushNotifications(@CurrentUser() user: AuthUser) {
    // 🔥 CORRIGÉ : notification de test neutre (avant : fausse « cotisation validée »
    // créée dans la liste du membre) ; fonctionne aussi pour le Grand Chef (associationId null).
    const { pushSent } = await this.service.createForUserWithPush({
      associationId: user.associationId ?? null,
      userId: user.id,
      message: 'Test réussi : les notifications push fonctionnent sur cet appareil.',
      type: NotificationType.SYSTEM_ALERT,
      title: 'Test des notifications',
      pushTitle: '🔔 Test des notifications',
      pushBody: 'Les notifications push fonctionnent sur cet appareil.',
    });

    // pushSent=false : aucun appareil abonné, ou push non configuré côté serveur (clés VAPID).
    return {
      pushSent,
      message: pushSent
        ? 'Notification de test envoyée.'
        : "Notification enregistrée, mais aucune push n'a pu être envoyée (aucun appareil abonné ou clés VAPID manquantes).",
    };
  }

  /**
   * Diffusion in-app / push vers une cible (toute l'association, une antenne
   * ou des membres précis). Réservée aux administrateurs.
   */
  @Post('dispatch')
  @UseGuards(RolesGuard)
  @Roles(UserRole.ANTENNA_ADMIN, UserRole.SUPER_ADMIN, UserRole.SYSTEM_ADMIN)
  async dispatchCustomCommunication(
    @CurrentUser() user: AuthUser,
    @Body() body: DispatchNotificationDto,
  ) {
    let targetUsers: { id: string }[] = [];
    const prisma = (this.service as any).prisma;

    // --- PÉRIMÈTRE DE L'ADMIN D'ANTENNE ---
    let allowedAntennaIds: string[] = [];
    if (user.role === UserRole.ANTENNA_ADMIN) {
      const assignments = await prisma.antennaAdminAssignment.findMany({
        where: { adminUserId: user.id, isActive: true },
        select: { antennaId: true },
      });
      allowedAntennaIds = assignments.map((a: { antennaId: string }) => a.antennaId);

      if (allowedAntennaIds.length === 0) {
        throw new ForbiddenException("Vous n'avez aucune antenne active assignée.");
      }
    }

    // --- RECHERCHE DES CIBLES ---
    if (body.targetType === 'ALL') {
      if (user.role === UserRole.SUPER_ADMIN) {
        // Super Admin : toute l'association
        targetUsers = await prisma.user.findMany({
          where: { associationId: user.associationId, status: 'ACTIVE' },
          select: { id: true },
        });
      } else if (user.role === UserRole.ANTENNA_ADMIN) {
        // Admin d'antenne : « tous » = tous les membres de SES antennes
        targetUsers = await prisma.user.findMany({
          where: {
            associationId: user.associationId,
            status: 'ACTIVE',
            memberships: { some: { antennaId: { in: allowedAntennaIds } } },
          },
          select: { id: true },
        });
      }
    } else if (body.targetType === 'ANTENNA') {
      let searchAntennaIds: string[];
      if (user.role === UserRole.ANTENNA_ADMIN) {
        if (body.targetId) {
          if (!allowedAntennaIds.includes(body.targetId)) {
            throw new ForbiddenException("Vous n'administrez pas cette antenne.");
          }
          searchAntennaIds = [body.targetId];
        } else {
          searchAntennaIds = allowedAntennaIds;
        }
      } else {
        if (!body.targetId) {
          throw new BadRequestException("L'antenne ciblée (targetId) est requise.");
        }
        searchAntennaIds = [body.targetId];
      }

      targetUsers = await prisma.user.findMany({
        where: {
          associationId: user.associationId,
          status: 'ACTIVE',
          memberships: { some: { antennaId: { in: searchAntennaIds } } },
        },
        select: { id: true },
      });
    } else if (body.targetType === 'MEMBER') {
      const idsToSearch =
        body.targetIds && body.targetIds.length > 0
          ? body.targetIds
          : body.targetId
            ? [body.targetId]
            : [];

      targetUsers = await prisma.user.findMany({
        where: {
          id: { in: idsToSearch },
          associationId: user.associationId,
          // Admin d'antenne : uniquement des membres de ses antennes
          ...(user.role === UserRole.ANTENNA_ADMIN
            ? { memberships: { some: { antennaId: { in: allowedAntennaIds } } } }
            : {}),
        },
        select: { id: true },
      });
    }

    if (targetUsers.length === 0) {
      return { message: 'Aucun membre valide trouvé pour cette cible (ou droits insuffisants).' };
    }

    // --- ENVOI DES NOTIFICATIONS (in-app et/ou push) ---
    if (body.channels.inApp || body.channels.push) {
      const promises = targetUsers.map(async (targetUser) => {
        await this.service
          .createForUserWithPush({
            associationId: user.associationId,
            userId: targetUser.id,
            type: NotificationType.SYSTEM_ALERT,
            title: body.title,
            message: body.message,
            pushTitle: body.channels.push ? body.title : undefined,
            pushBody: body.channels.push ? body.message : undefined,
          })
          .catch((e: any) => console.error(`Erreur Push pour ${targetUser.id}`, e));
      });

      await Promise.all(promises);
    }

    const note =
      body.channels.email || body.channels.sms
        ? " (les canaux e-mail et SMS ne sont pas traités ici : utilise la page Communications)"
        : '';

    return { message: `Message diffusé avec succès à ${targetUsers.length} membre(s).${note}` };
  }
}
