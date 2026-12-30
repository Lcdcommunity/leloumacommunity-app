// backend/src/modules/associations/associations.service.ts
//
// v1.1 — 🔥 CORRIGÉ : un champ facultatif vidé est enregistré « absent » (null) et non comme texte vide ; l'ancien
//   nom `website` (envoyé par le profil super admin) est accepté comme `websiteUrl` au lieu d'être ignoré.
//   Le téléphone du siège reçoit automatiquement l'indicatif du pays.
//
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '@prisma/client';
import { UpdateAssociationDto } from './dto/update-association.dto';
import { formatOrgPhone } from '../accounts/identifiers.db';

@Injectable()
export class AssociationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async getCurrent(associationId: string | null) {
    if (!associationId) {
      throw new ForbiddenException("Ce compte n'est rattaché à aucune association.");
    }
    const assoc = await this.prisma.association.findUnique({
      where: { id: associationId },
      include: { logoFile: true },
    });
    if (!assoc) throw new NotFoundException('Association introuvable.');
    return assoc;
  }

  async updateCurrent(associationId: string | null, data: UpdateAssociationDto) {
    const assoc = await this.getCurrent(associationId);

    // Champ facultatif : `undefined` = inchangé ; texte vide ou `null` (page Paramètres) = effacé.
    const optional = (value: string | null | undefined) => (value === undefined ? undefined : value?.trim() || null);
    const websiteUrl = data.websiteUrl !== undefined ? data.websiteUrl : data.website;

    const updated = await this.prisma.association.update({
      where: { id: assoc.id },
      data: {
        ...(data.name?.trim() ? { name: data.name.trim() } : {}),
        legalName: optional(data.legalName),
        registrationNumber: optional(data.registrationNumber),
        description: optional(data.description),
        phone:
          data.phone === undefined
            ? undefined
            : await formatOrgPhone(this.prisma, data.phone, { associationId: assoc.id, countries: [data.country, assoc.country] }),
        email: optional(data.email),
        websiteUrl: optional(websiteUrl),
        country: optional(data.country),
        city: optional(data.city),
        addressLine1: optional(data.addressLine1),
        addressLine2: optional(data.addressLine2),
        postalCode: optional(data.postalCode),
        // 🔥 CORRECTION : plus besoin de `as CurrencyCode` — le DTO valide
        // désormais la valeur via @IsEnum(CurrencyCode), data.defaultCurrency
        // est déjà correctement typé CurrencyCode ici.
        ...(data.defaultCurrency !== undefined ? { defaultCurrency: data.defaultCurrency } : {}),
        ...(data.originLocalities !== undefined ? { originLocalities: data.originLocalities } : {}),
        // 🔒 isActive : volontairement absent (SYSTEM_ADMIN uniquement).
        // 🔒 expenseValidationThreshold : volontairement absent — concept
        // exclusivement par devise désormais (table Pricing), voir
        // expenses.service.ts. La colonne reste en base mais n'est plus
        // jamais écrite ni lue par l'application.
        ...(data.logoFileId !== undefined ? { logoFileId: data.logoFileId } : {}),
      },
    });

    await this.notifications.notifySuperAdmins(
      updated.id,
      `Les informations générales de l'association "${updated.name}" ont été mises à jour.`,
      NotificationType.SYSTEM_ALERT,
    );

    return updated;
  }
}