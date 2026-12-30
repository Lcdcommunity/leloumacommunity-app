//backend/src/modules/events/events.service.ts
// 🔥 MODIFIÉ (12/2026) : connexion par téléphone : l'e-mail d'un compte est devenu facultatif.
//
// v1.5 — 🌍 LANGUES : la notification de publication (in-app + push) et l'email
//   de convocation sont rédigés dans la langue du membre (UserPreference.language :
//   fr · en · pt · ff ; défaut fr = texte inchangé). Le .ics suit la langue.
//
// v1.4 — 🆕 (1) updateEvent() prévient les membres quand l'HORAIRE ou le LIEU d'un
//   événement déjà publié change (EventNotificationsService.notifyEventUpdated :
//   notification + email, ancien horaire barré, .ics mis à jour). Une retouche de
//   description n'envoie rien. (2) L'email de convocation joint un fichier
//   calendrier (.ics, heures UTC → heure locale dans l'agenda du membre). (3) Les
//   notifications de publication portent désormais { kind:'event', eventId } pour
//   que les rappels automatiques retrouvent exactement les destinataires de la
//   convocation. Aucune autre logique modifiée.
//
// v1.3 — 🔥 CORRIGÉ (horaires des emails de convocation) : l'email affichait
//   l'heure du fuseau du serveur (UTC) alors que l'appli affiche l'heure
//   locale du membre. sendEventInvitationEmails() lit maintenant `country` et
//   `timezone` de chaque destinataire et transmet son fuseau (resolveUserTimezone)
//   à MailService.sendEventInvitation : chacun reçoit l'heure de SA position
//   (ex. 12h58 à Paris = 11h58 à Conakry). Aucune donnée d'événement modifiée.
//
// v1.2 — 🔥 CORRIGÉ (cloisonnement multi-tenant) : createEvent / updateEvent
//   rattachaient `antennaIds` (super admin), `memberIds` (invités) et
//   `coverImageId` tels que reçus, sans vérifier qu'ils appartiennent à
//   l'association de l'appelant : un super admin connaissant l'identifiant
//   d'une antenne d'une AUTRE association pouvait y publier son événement, et
//   inviter (notifier / pousser) des membres d'ailleurs. Nouveau contrôle
//   assertRefsInAssociation() : 400 si un identifiant ne vient pas de
//   l'association. Aucun changement pour les usages normaux.
//
// v1.1 — 🔥 CORRIGÉ (périmètre des ANTENNA_ADMIN) : l'antenne d'un admin
//   d'antenne était déduite de son adhésion principale (Membership). Or les
//   admins créés par le super admin n'ont QUE des affectations
//   (AntennaAdminAssignment), pas d'adhésion : `memberships[0]` était
//   undefined, d'où (1) un événement créé par eux sans antenne, donc visible
//   par toute l'association ; (2) une liste « admin » non filtrée ; (3) un
//   refus (403) systématique en modification/suppression de leurs propres
//   événements, y compris deleteEvent. Le périmètre vient maintenant des
//   affectations actives (getAdminAntennaIds, repli sur l'adhésion principale
//   pour les comptes historiques). Un admin multi-antennes peut gérer les
//   événements de toutes ses antennes ; à la création il peut cibler un
//   sous-ensemble de ses antennes via antennaIds, sinon toutes.
//
import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateEventDto, UpdateEventDto, RegisterAttendanceDto } from './dto/event.dto';
import { EventStatus, UserRole, Prisma, EventType, AttendanceStatus, NotificationType } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { MailService } from '../../common/services/mail.service';
import { eventMailTexts, normalizeMailLang, type MailLang } from '../../common/i18n/event-mail-texts';
import { resolveUserTimezone } from '../../common/utils/timezone.util';
import { buildEventIcs } from '../../common/utils/ics.util';
import { EventNotificationsService } from './event-notifications.service';
import { detectEventChanges, eventToIcsInput } from './event-notifications.util';

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly mailService: MailService,
    private readonly eventNotifications: EventNotificationsService,
  ) {}

  /**
   * Antennes gérées par un ANTENNA_ADMIN : affectations actives, sinon (comptes
   * historiques) antenne de son adhésion principale.
   */
  private async getAdminAntennaIds(userId: string): Promise<string[]> {
    const assignments = await this.prisma.antennaAdminAssignment.findMany({
      where: { adminUserId: userId, isActive: true },
      select: { antennaId: true },
    });
    if (assignments.length > 0) return assignments.map((a) => a.antennaId);

    const membership = await this.prisma.membership.findFirst({
      where: { userId, isPrimary: true },
      select: { antennaId: true },
    });
    return membership ? [membership.antennaId] : [];
  }

  /**
   * Vérifie que les antennes, membres invités et image de couverture fournis
   * appartiennent bien à l'association de l'appelant (cloisonnement strict).
   */
  private async assertRefsInAssociation(
    associationId: string,
    refs: { antennaIds?: string[]; memberIds?: string[]; coverImageId?: string | null },
  ): Promise<void> {
    const antennaIds = Array.from(new Set(refs.antennaIds ?? []));
    if (antennaIds.length > 0) {
      const n = await this.prisma.antenna.count({ where: { id: { in: antennaIds }, associationId } });
      if (n !== antennaIds.length) {
        throw new BadRequestException('Une ou plusieurs antennes sont introuvables dans votre association.');
      }
    }

    const memberIds = Array.from(new Set(refs.memberIds ?? []));
    if (memberIds.length > 0) {
      const n = await this.prisma.user.count({ where: { id: { in: memberIds }, associationId } });
      if (n !== memberIds.length) {
        throw new BadRequestException('Un ou plusieurs membres invités sont introuvables dans votre association.');
      }
    }

    if (refs.coverImageId) {
      const asset = await this.prisma.fileAsset.findFirst({
        where: { id: refs.coverImageId, associationId },
        select: { id: true },
      });
      if (!asset) throw new BadRequestException('Image de couverture introuvable.');
    }
  }

  // ==========================================
  // LECTURE DES ÉVÉNEMENTS (Admins & Membres)
  // ==========================================
  async listEvents(userId: string, role: UserRole, associationId: string, page = 1, pageSize = 20, status?: string, type?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { memberships: { where: { isPrimary: true } } }
    });

    if (!user) throw new NotFoundException("Utilisateur introuvable");

    const antennaId = user.memberships[0]?.antennaId;

    const where: Prisma.EventWhereInput = {
      associationId: associationId,
      ...(status ? { status: status as EventStatus } : {}),
      ...(type ? { type: type as EventType } : {})
    };

    if (role === UserRole.MEMBER) {
      where.status = EventStatus.PUBLISHED; 

      const memberOrCondition: Prisma.EventWhereInput[] = [
        { antennas: { none: {} } },
        { attendees: { some: { userId: user.id } } }
      ];

      if (antennaId) {
        memberOrCondition.push({ 
          antennas: { 
            some: { 
              id: { equals: antennaId } 
            } 
          } 
        });
      }

      where.AND = [
        { associationId: associationId },
        { OR: memberOrCondition }
      ];
    } else if (role === UserRole.ANTENNA_ADMIN) {
      const adminAntennaIds = await this.getAdminAntennaIds(userId);
      if (adminAntennaIds.length > 0) {
        where.antennas = { some: { id: { in: adminAntennaIds } } };
      }
    }

    const [total, items] = await Promise.all([
      this.prisma.event.count({ where }),
      this.prisma.event.findMany({
        where,
        orderBy: { startsAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          antennas: { select: { id: true, name: true, code: true } },
          coverImage: { select: { url: true } },
          _count: { select: { attendees: true } },
          attendees: { 
            where: { userId: userId }, 
            select: { status: true } 
          }
        }
      })
    ]);

    return { items, total, page, pageSize };
  }

  // ==========================================
  // RÉCUPÉRATION DES PRÉSENCES (RSVP)
  // ==========================================
  async listEventAttendances(associationId: string, eventId: string, page = 1, pageSize = 50, status?: string) {
    const event = await this.prisma.event.findFirst({ 
      where: { id: eventId, associationId: associationId } 
    });

    if (!event) throw new NotFoundException('Événement introuvable');

    const where: Prisma.EventAttendanceWhereInput = {
      eventId: eventId,
      ...(status ? { status: status as AttendanceStatus } : {})
    };

    const [total, items] = await Promise.all([
      this.prisma.eventAttendance.count({ where }),
      this.prisma.eventAttendance.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } }
        },
        orderBy: { updatedAt: 'desc' }
      })
    ]);

    return { items, total, page, pageSize };
  }

  // ==========================================
  // GESTION PAR LES ADMINS (Créer, Modifier, Supprimer)
  // ==========================================
  async createEvent(userId: string, associationId: string, dto: CreateEventDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { memberships: { where: { isPrimary: true } } }
    });

    if (!user) throw new NotFoundException("Utilisateur introuvable");

    await this.assertRefsInAssociation(associationId, {
      antennaIds: dto.antennaIds,
      memberIds: dto.memberIds,
      coverImageId: dto.coverImageId,
    });

    let connectAntennas = [];
    if (user.role === UserRole.SUPER_ADMIN && dto.antennaIds && dto.antennaIds.length > 0) {
      connectAntennas = dto.antennaIds.map(id => ({ id }));
    } else if (user.role === UserRole.ANTENNA_ADMIN) {
      const adminAntennaIds = await this.getAdminAntennaIds(userId);
      const requested = (dto.antennaIds || []).filter((id) => adminAntennaIds.includes(id));
      const targetIds = requested.length > 0 ? requested : adminAntennaIds;
      connectAntennas = targetIds.map((id) => ({ id }));
    }

    const inviteAll = dto.inviteAll !== false; 
    const specificMemberIds: string[] = dto.memberIds || [];

    let attendeesCreation = {};
    if (!inviteAll && specificMemberIds.length > 0) {
      attendeesCreation = {
        create: specificMemberIds.map((mId: string) => ({ userId: mId, status: AttendanceStatus.INVITED }))
      };
    }

    const event = await this.prisma.event.create({
      data: {
        association: { connect: { id: associationId } },
        title: dto.title,
        description: dto.description,
        type: (dto.type as EventType) || EventType.OTHER,
        status: (dto.status as EventStatus) || EventStatus.DRAFT,
        startsAt: new Date(dto.startsAt),
        endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
        locationText: dto.locationText,
        isOnline: dto.isOnline || false,
        meetingLink: dto.meetingLink,
        ...(dto.coverImageId ? { coverImage: { connect: { id: dto.coverImageId } } } : {}),
        ...(connectAntennas.length > 0 ? { antennas: { connect: connectAntennas } } : {}),
        ...(Object.keys(attendeesCreation).length > 0 ? { attendees: attendeesCreation } : {})
      }
    });

    if (event.status === EventStatus.PUBLISHED) {
      await this.notifyEventPublished(
        associationId, 
        event, 
        specificMemberIds, 
        inviteAll, 
        connectAntennas.map(a => a.id)
      );
    }

    return event;
  }

  async updateEvent(userId: string, associationId: string, eventId: string, dto: UpdateEventDto) {
    const event = await this.prisma.event.findFirst({ 
      where: { id: eventId, associationId: associationId },
      include: { antennas: true }
    });

    if (!event) throw new NotFoundException('Événement introuvable dans votre association');

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { memberships: { where: { isPrimary: true } } }
    });

    if (user?.role === UserRole.ANTENNA_ADMIN) {
      const adminAntennaIds = await this.getAdminAntennaIds(userId);
      const belongsToAdminAntenna = event.antennas.some(a => adminAntennaIds.includes(a.id));
      if (!belongsToAdminAntenna) {
        throw new ForbiddenException("Vous n'avez pas le droit de modifier cet événement");
      }
    }

    await this.assertRefsInAssociation(associationId, {
      antennaIds: dto.antennaIds,
      memberIds: dto.memberIds,
      coverImageId: dto.coverImageId,
    });

    const updateData: Prisma.EventUpdateInput = {
      title: dto.title,
      description: dto.description,
      type: dto.type as EventType,
      status: dto.status as EventStatus,
      startsAt: dto.startsAt ? new Date(dto.startsAt) : undefined,
      endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
      locationText: dto.locationText,
      isOnline: dto.isOnline,
      meetingLink: dto.meetingLink,
      ...(dto.coverImageId ? { coverImage: { connect: { id: dto.coverImageId } } } : {})
    };

    let targetAntennaIds = event.antennas.map(a => a.id);

    if (user?.role === UserRole.SUPER_ADMIN && dto.antennaIds) {
      updateData.antennas = { set: dto.antennaIds.map(id => ({ id })) };
      targetAntennaIds = dto.antennaIds;
    }

    const inviteAll = dto.inviteAll !== false;
    const specificMemberIds: string[] = dto.memberIds || [];

    if (inviteAll === false && specificMemberIds.length > 0) {
      updateData.attendees = {
        deleteMany: {}, 
        create: specificMemberIds.map((mId: string) => ({ userId: mId, status: AttendanceStatus.INVITED })) 
      };
    } else if (inviteAll === true) {
      updateData.attendees = {
        deleteMany: {}
      };
    }

    const updatedEvent = await this.prisma.event.update({
      where: { id: eventId },
      data: updateData
    });

    if (event.status !== EventStatus.PUBLISHED && updatedEvent.status === EventStatus.PUBLISHED) {
      await this.notifyEventPublished(
        associationId, 
        updatedEvent, 
        specificMemberIds, 
        inviteAll, 
        targetAntennaIds
      );
    } else if (event.status === EventStatus.PUBLISHED && updatedEvent.status === EventStatus.PUBLISHED) {
      // 🆕 Événement déjà publié : avis aux membres si l'horaire ou le lieu a changé.
      const changes = detectEventChanges(event, updatedEvent);
      if (changes.timeChanged || changes.placeChanged) {
        try {
          await this.eventNotifications.notifyEventUpdated({
            associationId,
            previous: event,
            updated: updatedEvent,
            changes,
            inviteAll,
            specificMemberIds,
            antennaIds: targetAntennaIds,
          });
        } catch (err) {
          // Ne jamais faire échouer la modification elle-même à cause d'un avis.
          console.error(`[EventsService] Échec de l'avis de modification pour l'événement ${eventId}:`, err);
        }
      }
    }

    return updatedEvent;
  }

  async deleteEvent(associationId: string, eventId: string, role: UserRole, userId: string) {
    const event = await this.prisma.event.findFirst({ 
      where: { id: eventId, associationId: associationId },
      include: { antennas: true }
    });

    if (!event) throw new NotFoundException('Événement introuvable');

    if (role === UserRole.ANTENNA_ADMIN) {
      const adminAntennaIds = await this.getAdminAntennaIds(userId);
      const belongsToAdminAntenna = event.antennas.some(a => adminAntennaIds.includes(a.id));
      if (!belongsToAdminAntenna) {
        throw new ForbiddenException("Action non autorisée sur cet événement");
      }
    }

    return this.prisma.event.delete({ where: { id: eventId } });
  }

  // ==========================================
  // PARTICIPATION DES MEMBRES (Présence)
  // ==========================================
  async registerAttendance(userId: string, associationId: string, eventId: string, dto: RegisterAttendanceDto) {
    const event = await this.prisma.event.findFirst({ 
      where: { id: eventId, associationId: associationId } 
    });

    if (!event) throw new NotFoundException('Événement introuvable');

    return this.prisma.eventAttendance.upsert({
      where: {
        eventId_userId: { eventId, userId }
      },
      update: {
        status: dto.status,
      },
      create: {
        eventId,
        userId,
        status: dto.status,
      }
    });
  }

  // ==========================================
  // 🔥 UTILS : PROPULSION DES NOTIFICATIONS (push/in-app + email)
  // ==========================================
  private async notifyEventPublished(
    associationId: string, 
    event: any, 
    specificMemberIds: string[], 
    inviteAll: boolean, 
    antennaIds: string[]
  ) {
    const targetUserIds = new Set<string>();

    if (!inviteAll && specificMemberIds.length > 0) {
      specificMemberIds.forEach(id => targetUserIds.add(id));
    } 
    else if (antennaIds && antennaIds.length > 0) {
      const members = await this.prisma.membership.findMany({
        where: { antennaId: { in: antennaIds }, status: 'APPROVED' },
        select: { userId: true }
      });
      members.forEach(m => targetUserIds.add(m.userId));
    } 
    else {
      const users = await this.prisma.user.findMany({
        where: { associationId, status: 'ACTIVE' },
        select: { id: true }
      });
      users.forEach(u => targetUserIds.add(u.id));
    }

    // 🌍 Langue de chaque destinataire (UserPreference.language, défaut fr)
    const prefs = await this.prisma.userPreference.findMany({
      where: { userId: { in: Array.from(targetUserIds) } },
      select: { userId: true, language: true },
    });
    const langByUser = new Map<string, MailLang>(prefs.map(p => [p.userId, normalizeMailLang(p.language)]));

    const notifyPromises = Array.from(targetUserIds).map(userId => {
      const N = eventMailTexts(langByUser.get(userId)).notif;
      return this.notifications.createForUserWithPush({
        associationId,
        userId,
        type: NotificationType.EVENT_PUBLISHED,
        title: N.publishedTitle,
        message: N.publishedMessage(event.title),
        metadata: { kind: 'event', eventId: event.id }, // 🆕 permet aux rappels de retrouver les destinataires
        pushTitle: N.publishedPushTitle,
        pushBody: N.publishedPushBody(event.title),
      }).catch(err => console.error(`[EventsService] Échec notif pour user ${userId}:`, err));
    });

    await Promise.all([
      Promise.all(notifyPromises),
      this.sendEventInvitationEmails(associationId, event, Array.from(targetUserIds)),
    ]);
  }

  // 🔥 AJOUT : envoie l'email de convocation à chaque membre ciblé.
  private async sendEventInvitationEmails(associationId: string, event: any, targetUserIds: string[]) {
    if (targetUserIds.length === 0) return;

    const [association, users] = await Promise.all([
      this.prisma.association.findUnique({
        where: { id: associationId },
        select: {
          name: true,
          legalName: true,
          domainName: true,
          logoFile: { select: { url: true } }
        }
      }),
      this.prisma.user.findMany({
        where: { id: { in: targetUserIds } },
        select: {
          id: true, email: true, firstName: true, lastName: true, country: true, timezone: true,
          preferences: { select: { language: true } }, // 🌍 langue du membre
        }
      })
    ]);

    const associationName = association?.legalName || association?.name || 'votre association';
    const logoUrl = association?.logoFile?.url ?? undefined;
    const associationDomain = association?.domainName ?? undefined;

    const displayTitle = typeof event.title === 'string'
      ? event.title.replace(/^\[.*?\]\s*/, '')
      : event.title;

    // 🆕 .ics (UTC), une fois par langue (le fuseau est géré par l'agenda du membre)
    const icsByLang = new Map<MailLang, string>();
    const icsFor = (lang: MailLang): string => {
      let ics = icsByLang.get(lang);
      if (!ics) {
        ics = buildEventIcs(eventToIcsInput(event, associationDomain, lang));
        icsByLang.set(lang, ics);
      }
      return ics;
    };

    const emailPromises = users
      .filter(u => !!u.email)
      .map(u => {
        const language = normalizeMailLang(u.preferences?.language);
        return this.mailService.sendEventInvitation({
          to: u.email!,
          firstName: u.firstName,
          lastName: u.lastName,
          associationName,
          eventTitle: displayTitle,
          eventType: event.type, // 🔥 AJOUT : nécessaire pour construire "à une réunion" / "à une assemblée générale" / etc.
          eventDescription: event.description,
          startsAt: event.startsAt,
          timeZone: resolveUserTimezone(u), // 🔥 heure affichée selon la position du membre
          isOnline: event.isOnline,
          meetingLink: event.meetingLink,
          locationText: event.locationText,
          logoUrl,
          associationDomain,
          icsContent: icsFor(language),
          language,
        }).catch(err => console.error(`[EventsService] Échec email d'invitation pour user ${u.id}:`, err));
      });

    await Promise.all(emailPromises);
  }
}