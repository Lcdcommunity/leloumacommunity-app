// backend/src/modules/notifications/push.service.ts
//
// v2.0 — 🔥 CORRIGÉ (notifications push qui n'arrivaient pas) :
//   1. L'abonnement vaut consentement : saveSubscription() enregistre aussi la
//      préférence `pushNotifications = true` (avant, elle n'était écrite que si le
//      membre cliquait ensuite sur « Enregistrer », et NotificationsService ne
//      poussait que si elle était vraie). removeSubscription() la repasse à
//      false uniquement quand il ne reste plus aucun appareil abonné.
//   2. Le désabonnement ne supprime plus que les abonnements DE L'UTILISATEUR
//      connecté (avant : n'importe quel endpoint connu).
//   3. Les abonnements refusés par le service push (401/403 : clé VAPID
//      différente de celle de l'abonnement, en plus de 404/410 : expirés) sont
//      supprimés ; le navigateur se réabonne seul au prochain chargement
//      (hooks/usePushNotifications côté web).
//   4. Chaque push porte un lien de clic (`data.url`) adapté au rôle et au type
//      (avant, le clic menait à des pages inexistantes comme /member/projets).
//   5. Plus d'icône/badge inexistants (/icon-192x192.png, /badge-72x72.png) :
//      logo de l'association si elle en a un, sinon rien (icône du navigateur).
//   6. Nouveau : getPublicKey() — clé publique VAPID servie par l'API pour que le
//      web n'ait plus à dupliquer la clé dans NEXT_PUBLIC_VAPID_KEY (clé
//      désynchronisée entre Vercel et le serveur = push silencieusement refusées).
//   7. sendToUser() accepte un associationId null (Grand Chef, SYSTEM_ADMIN) et
//      nouveau sendToUsers() pour un envoi groupé (une requête pour trouver les
//      destinataires abonnés).
//
import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  sendNotification,
  PushSubscription as WebPushSubscription,
} from 'web-push';

interface PushPayload {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  tag?: string;
  requireInteraction?: boolean;
  actions?: Array<{ action: string; title: string }>;
  data?: Record<string, unknown>;
}

// 🔥 AJOUT : cache mémoire courte durée pour le logo d'association (même
// pattern que isAllowedOrigin() dans main.ts, 60s) — évite une requête
// Prisma par destinataire quand une notification push part vers plusieurs
// personnes d'un coup (ex. tous les admins d'une antenne).
const LOGO_CACHE_TTL_MS = 60_000;

// Lien ouvert au clic sur la notification, selon le rôle et le type.
const ROLE_BASE: Record<string, string> = {
  SYSTEM_ADMIN: '/system-admin',
  SUPER_ADMIN: '/super-admin',
  ANTENNA_ADMIN: '/admin',
  MEMBER: '/member',
};

// Préfixe de type de notification → sous-page (existe pour member, admin et super-admin).
const TYPE_SECTION: Array<[string, string]> = [
  ['EVENT_', 'events'],
  ['CONTRIBUTION_', 'contributions'],
  ['REMINDER_CONTRIBUTION', 'contributions'],
  ['EXPENSE_', 'expenses'],
  ['PROJECT_PROPOSAL_', 'project-proposals'],
  ['PROJECT_', 'projects'],
  ['DOCUMENT_', 'documents'],
  ['NEWS_', 'contents'],
];

// Sous-pages qui n'existent pas pour un rôle donné → on retombe sur /notifications.
const MISSING_SECTIONS: Record<string, string[]> = {
  MEMBER: ['project-proposals'],
  SYSTEM_ADMIN: ['events', 'contributions', 'expenses', 'project-proposals', 'projects', 'documents', 'contents'],
};

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private vapidEnabled = false;
  private readonly logoCache = new Map<string, { url: string | null; expiresAt: number }>();

  constructor(private readonly prisma: PrismaService) {}

  setVapidEnabled(enabled: boolean): void {
    this.vapidEnabled = enabled;
  }

  /** Clé publique VAPID (publique par nature) ; null si le push n'est pas configuré. */
  getPublicKey(): string | null {
    if (!this.vapidEnabled) return null;
    return process.env.VAPID_PUBLIC_KEY || null;
  }

  /** Lien ouvert au clic : /<rôle>/<section selon le type> ou /<rôle>/notifications. */
  private resolveClickUrl(role: string | undefined, type?: unknown): string {
    const base = ROLE_BASE[role ?? 'MEMBER'] ?? '/member';
    if (typeof type === 'string') {
      const match = TYPE_SECTION.find(([prefix]) => type.startsWith(prefix));
      if (match && !(MISSING_SECTIONS[role ?? 'MEMBER'] ?? []).includes(match[1])) {
        return `${base}/${match[1]}`;
      }
    }
    return `${base}/notifications`;
  }

  /**
   * 🔥 AJOUT : résout dynamiquement le logo de l'association pour l'utiliser
   * comme icône de notification push — remplace le repli LCD en dur par le
   * vrai logo de l'association concernée, sans toucher à chaque site
   * d'appel de notifications.service.ts (tous passent déjà associationId).
   */
  private async getAssociationLogoUrl(associationId: string | null): Promise<string | null> {
    if (!associationId) return null;

    const cached = this.logoCache.get(associationId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.url;
    }

    const association = await this.prisma.association.findUnique({
      where: { id: associationId },
      select: { logoFile: { select: { url: true } } },
    });

    const url = association?.logoFile?.url ?? null;
    this.logoCache.set(associationId, { url, expiresAt: Date.now() + LOGO_CACHE_TTL_MS });
    return url;
  }

  /**
   * Sauvegarde une subscription push pour un utilisateur.
   * S'abonner = accepter les push : la préférence est mise à jour dans la foulée.
   */
  async saveSubscription(
    userId: string,
    associationId: string | null,
    dto: {
      endpoint: string;
      expirationTime?: number | null;
      keys: { p256dh: string; auth: string };
    },
  ): Promise<{ success: boolean; message: string }> {
    try {
      const user = await this.prisma.user.findFirst({
        where: { id: userId, ...(associationId ? { associationId } : {}) },
        select: { id: true },
      });

      if (!user) {
        throw new Error('Utilisateur non trouvé');
      }

      await this.prisma.pushSubscription.upsert({
        where: { endpoint: dto.endpoint },
        create: {
          userId,
          endpoint: dto.endpoint,
          p256dh: dto.keys.p256dh,
          auth: dto.keys.auth,
          expirationTime: dto.expirationTime
            ? new Date(dto.expirationTime)
            : null,
        },
        update: {
          userId, // un même appareil peut changer de compte : l'abonnement suit le dernier connecté
          p256dh: dto.keys.p256dh,
          auth: dto.keys.auth,
          expirationTime: dto.expirationTime
            ? new Date(dto.expirationTime)
            : null,
          updatedAt: new Date(),
        },
      });

      await this.prisma.userPreference.upsert({
        where: { userId },
        create: { userId, pushNotifications: true },
        update: { pushNotifications: true },
      });

      this.logger.log(`Subscription push sauvegardée pour user ${userId}`);
      return { success: true, message: 'Subscription enregistrée' };
    } catch (error) {
      this.logger.error('Erreur sauvegarde subscription:', error);
      throw error;
    }
  }

  /**
   * Désabonnement demandé par l'utilisateur : supprime SES abonnements pour cet
   * endpoint ; s'il ne lui reste aucun appareil abonné, la préférence passe à false.
   */
  async removeUserSubscription(userId: string, endpoint: string): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({ where: { endpoint, userId } });

    const remaining = await this.prisma.pushSubscription.count({ where: { userId } });
    if (remaining === 0) {
      await this.prisma.userPreference
        .updateMany({ where: { userId }, data: { pushNotifications: false } })
        .catch(() => undefined);
    }
    this.logger.log(`Subscription supprimée (user ${userId}): ${endpoint.slice(0, 30)}...`);
  }

  /**
   * Suppression technique d'un abonnement invalide/expiré (n'altère pas la
   * préférence : le navigateur se réabonne seul au prochain chargement).
   */
  async removeSubscription(endpoint: string): Promise<void> {
    await this.prisma.pushSubscription.deleteMany({
      where: { endpoint },
    });
    this.logger.log(`Subscription supprimée: ${endpoint.slice(0, 30)}...`);
  }

  /**
   * Envoie une notification push à un utilisateur spécifique
   */
  async sendToUser(
    userId: string,
    associationId: string | null,
    payload: PushPayload,
  ): Promise<{ sent: number; failed: number }> {
    if (!this.vapidEnabled) {
      this.logger.warn('VAPID non configuré - notification non envoyée');
      return { sent: 0, failed: 1 };
    }

    const subscriptions = await this.prisma.pushSubscription.findMany({
      where: {
        userId,
        ...(associationId ? { user: { associationId } } : {}),
      },
      include: { user: { select: { role: true } } },
    });

    if (subscriptions.length === 0) {
      this.logger.debug(`Aucune subscription pour user ${userId}`);
      return { sent: 0, failed: 0 };
    }

    // 🔥 AJOUT : icône dynamique par association (logo réel) si l'appelant
    // n'en a pas fourni une explicitement ; sinon aucune icône (le navigateur
    // affiche la sienne) plutôt qu'un fichier inexistant.
    const resolvedIcon = payload.icon || (await this.getAssociationLogoUrl(associationId)) || undefined;
    const role = subscriptions[0].user?.role;
    const data = {
      ...(payload.data || {}),
      url: (payload.data?.url as string | undefined) ?? this.resolveClickUrl(role, payload.data?.type),
    };

    let sent = 0;
    let failed = 0;

    for (const sub of subscriptions) {
      try {
        const pushSub: WebPushSubscription = {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        };

        const notificationPayload = JSON.stringify({
          notification: {
            title: payload.title,
            body: payload.body,
            ...(resolvedIcon ? { icon: resolvedIcon } : {}),
            ...(payload.badge ? { badge: payload.badge } : {}),
            tag: payload.tag || 'default',
            requireInteraction: payload.requireInteraction ?? false,
            actions: payload.actions || [],
            data,
          },
        });

        await sendNotification(pushSub, notificationPayload);
        sent++;
        this.logger.debug(`Push envoyée à ${userId}`);
      } catch (error: any) {
        failed++;
        this.logger.error(
          `Erreur push pour ${userId} (HTTP ${error.statusCode ?? '?'}):`,
          error.message || error,
        );

        // Endpoint expiré (404/410) ou abonnement fait avec une autre clé VAPID /
        // refusé par le service push (401/403) : inutilisable, on le supprime.
        if ([401, 403, 404, 410].includes(error.statusCode)) {
          await this.removeSubscription(sub.endpoint);
        }
      }
    }

    return { sent, failed };
  }

  /**
   * Envoi groupé : ne contacte que les utilisateurs réellement abonnés
   * (une seule requête pour les trouver).
   */
  async sendToUsers(
    userIds: string[],
    associationId: string | null,
    payload: PushPayload,
  ): Promise<{ sent: number; failed: number }> {
    if (userIds.length === 0) return { sent: 0, failed: 0 };

    const subscribed = await this.prisma.pushSubscription.findMany({
      where: { userId: { in: userIds } },
      select: { userId: true },
      distinct: ['userId'],
    });

    let totalSent = 0;
    let totalFailed = 0;
    for (const { userId } of subscribed) {
      const result = await this.sendToUser(userId, associationId, payload);
      totalSent += result.sent;
      totalFailed += result.failed;
    }
    return { sent: totalSent, failed: totalFailed };
  }

  /**
   * Envoie une notification à tous les admins d'une antenne
   */
  async sendToAntennaAdmins(
    antennaId: string,
    associationId: string,
    payload: PushPayload,
  ): Promise<{ sent: number; failed: number }> {
    const assignments = await this.prisma.antennaAdminAssignment.findMany({
      where: {
        antennaId,
        associationId,
        isActive: true,
      },
      select: { adminUserId: true },
    });

    const result = await this.sendToUsers(
      assignments.map((a) => a.adminUserId),
      associationId,
      payload,
    );

    this.logger.log(
      `Push aux admins antenne ${antennaId}: ${result.sent} envoyées, ${result.failed} échecs`,
    );
    return result;
  }

  /**
   * Envoie une notification à tous les membres d'une antenne
   */
  async sendToAntennaMembers(
    antennaId: string,
    associationId: string,
    payload: PushPayload,
    excludeUserIds?: string[],
  ): Promise<{ sent: number; failed: number }> {
    const members = await this.prisma.user.findMany({
      where: {
        associationId,
        memberships: {
          some: { antennaId },
        },
        id: excludeUserIds ? { notIn: excludeUserIds } : undefined,
        status: 'ACTIVE',
        pushSubscriptions: { some: {} },
      },
      select: { id: true },
    });

    const result = await this.sendToUsers(
      members.map((m) => m.id),
      associationId,
      payload,
    );

    this.logger.log(
      `Push aux membres antenne ${antennaId}: ${result.sent} envoyées, ${result.failed} échecs`,
    );
    return result;
  }

  /**
   * Envoie une notification à tous les Super Admins
   */
  async sendToSuperAdmins(
    associationId: string,
    payload: PushPayload,
  ): Promise<{ sent: number; failed: number }> {
    const superAdmins = await this.prisma.user.findMany({
      where: {
        associationId,
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        pushSubscriptions: { some: {} },
      },
      select: { id: true },
    });

    const result = await this.sendToUsers(
      superAdmins.map((a) => a.id),
      associationId,
      payload,
    );

    this.logger.log(
      `Push aux Super Admins: ${result.sent} envoyées, ${result.failed} échecs`,
    );
    return result;
  }

  /**
   * Nettoie les subscriptions expirées (job périodique)
   */
  async cleanupExpiredSubscriptions(): Promise<{ deleted: number }> {
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

    const result = await this.prisma.pushSubscription.deleteMany({
      where: {
        OR: [
          { updatedAt: { lt: threeMonthsAgo } },
          {
            expirationTime: {
              lt: new Date(),
            },
          },
        ],
      },
    });

    this.logger.log(`${result.count} subscriptions expirées nettoyées`);
    return { deleted: result.count };
  }
}
