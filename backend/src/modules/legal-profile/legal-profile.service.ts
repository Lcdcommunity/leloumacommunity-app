// backend/src/modules/legal-profile/legal-profile.service.ts
//
// v1.0 — 🆕 NOUVEAU : service du module « Mentions légales & confidentialité » (isolé).
//   • Lecture publique par domaine / code (même résolution que /public/theme).
//   • Profil de l'association stocké dans AssociationSetting (clé `legal.profile`) : AUCUNE migration.
//   • Écriture réservée au super admin de l'association (la sienne) et au Grand Chef (n'importe laquelle).
//   • Les valeurs de repli viennent des colonnes existantes de l'association (nom, adresse, téléphone…).
//
// v1.1 — 🆕 Le téléphone saisi reçoit automatiquement l'indicatif du pays de l'association.
//
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AuditAction, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { normalizeDomain } from '../../common/utils/domain.util';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import type { LegalAssociationFacts, LegalDocument, StoredLegalProfile } from './legal.types';
import { LEGAL_SETTING_KEY, parseFactsInput, parseProfileInput, readStoredProfile } from './legal-profile-policy';
import { buildMentionsDocument, buildPrivacyDocument } from './legal-template';
import { formatOrgPhone } from '../accounts/identifiers.db';
import { LEGAL_TEMPLATE_VERSION } from './legal-platform.constants';

export interface LegalBundle {
  associationId: string;
  associationName: string;
  logoUrl: string | null;
  templateVersion: string;
  updatedAt: string | null;
  documents: { mentions: LegalDocument; privacy: LegalDocument };
}

@Injectable()
export class LegalProfileService {
  private readonly logger = new Logger(LegalProfileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async loadAssociation(where: Prisma.AssociationWhereInput) {
    return this.prisma.association.findFirst({
      where,
      select: {
        id: true, name: true, legalName: true, registrationNumber: true, addressLine1: true, addressLine2: true,
        postalCode: true, city: true, country: true, phone: true, email: true,
        logoFile: { select: { url: true } },
      },
    });
  }

  private toFacts(a: NonNullable<Awaited<ReturnType<LegalProfileService['loadAssociation']>>>): LegalAssociationFacts {
    return {
      name: a.name,
      legalName: a.legalName,
      registrationNumber: a.registrationNumber,
      addressLine1: a.addressLine1,
      addressLine2: a.addressLine2,
      postalCode: a.postalCode,
      city: a.city,
      country: a.country,
      phone: a.phone,
      email: a.email,
      logoUrl: a.logoFile?.url ?? null,
    };
  }

  private async readSetting(associationId: string) {
    const row = await this.prisma.associationSetting.findUnique({
      where: { associationId_key: { associationId, key: LEGAL_SETTING_KEY } },
      select: { value: true, updatedAt: true },
    });
    return { profile: readStoredProfile(row?.value), updatedAt: row?.updatedAt ?? null, exists: !!row };
  }

  private bundle(facts: LegalAssociationFacts, id: string, profile: StoredLegalProfile, updatedAt: Date | null): LegalBundle {
    return {
      associationId: id,
      associationName: facts.name,
      logoUrl: facts.logoUrl ?? null,
      templateVersion: LEGAL_TEMPLATE_VERSION,
      updatedAt: updatedAt ? updatedAt.toISOString() : null,
      documents: {
        mentions: buildMentionsDocument(facts, profile, profile.sections),
        privacy: buildPrivacyDocument(facts, profile),
      },
    };
  }

  // ─── Lecture publique (sans authentification) ──────────────────────────────

  async getPublic(domain?: string, code?: string): Promise<LegalBundle> {
    const cleanDomain = normalizeDomain(domain);
    const cleanCode = typeof code === 'string' && code.trim() ? code.trim().slice(0, 60) : undefined;
    if (!cleanDomain && !cleanCode) {
      throw new NotFoundException("Veuillez fournir un domaine ou un code d'association.");
    }
    const assoc = await this.loadAssociation({
      isActive: true,
      OR: [cleanDomain ? { domainName: cleanDomain } : undefined, cleanCode ? { code: cleanCode } : undefined].filter(
        Boolean,
      ) as Prisma.AssociationWhereInput[],
    });
    if (!assoc) throw new NotFoundException('Association introuvable ou inactive.');
    const { profile, updatedAt } = await this.readSetting(assoc.id);
    return this.bundle(this.toFacts(assoc), assoc.id, profile, updatedAt);
  }

  // ─── Lecture / écriture pour l'administration ──────────────────────────────

  /** Profil brut (pour le formulaire) + documents construits (aperçu). */
  async getForAdmin(associationId: string) {
    const assoc = await this.loadAssociation({ id: associationId });
    if (!assoc) throw new NotFoundException('Association introuvable.');
    const { profile, updatedAt, exists } = await this.readSetting(associationId);
    const facts = this.toFacts(assoc);
    return {
      profile,
      configured: exists,
      // Valeurs de repli lues sur l'association : affichées en « placeholder » dans le formulaire.
      fallbacks: {
        legalName: assoc.legalName ?? assoc.name,
        displayName: assoc.name,
        shortName: assoc.name,
        headOffice: [assoc.addressLine1, assoc.addressLine2, [assoc.postalCode, assoc.city].filter(Boolean).join(' '), assoc.country]
          .filter((x) => x && String(x).trim())
          .join(', '),
        declaration: assoc.registrationNumber ?? '',
        phone: assoc.phone ?? '',
        email: assoc.email ?? '',
      },
      ...this.bundle(facts, associationId, profile, updatedAt),
    };
  }

  async save(actor: AuthUser, associationId: string, body: unknown) {
    const assoc = await this.loadAssociation({ id: associationId });
    if (!assoc) throw new NotFoundException('Association introuvable.');
    const { value, errors } = parseProfileInput(body);
    if (errors.length) throw new BadRequestException(errors.join(' '));
    if (value.phone) value.phone = (await formatOrgPhone(this.prisma, value.phone, { associationId })) ?? value.phone;

    await this.prisma.associationSetting.upsert({
      where: { associationId_key: { associationId, key: LEGAL_SETTING_KEY } },
      create: {
        associationId,
        key: LEGAL_SETTING_KEY,
        value: value as unknown as Prisma.InputJsonValue,
        description: 'Mentions légales & confidentialité : variables de l\'association et sections libres.',
        updatedByUserId: actor.id,
      },
      update: { value: value as unknown as Prisma.InputJsonValue, updatedByUserId: actor.id },
    });

    try {
      await this.audit.log({
        associationId,
        actorUserId: actor.id,
        action: AuditAction.UPDATE,
        entity: 'LegalProfile',
        entityId: associationId,
        details: { sections: value.sections.length, fields: Object.keys(value).filter((k) => k !== 'v' && k !== 'sections').length },
      });
    } catch (err) {
      this.logger.warn(`Audit du profil légal non enregistré : ${(err as Error)?.message ?? err}`);
    }
    return this.getForAdmin(associationId);
  }

  /**
   * Aperçu SANS écriture : documents construits depuis une saisie. Association existante → données lues en base ;
   * sinon (formulaire de déploiement) → `facts` saisis dans le formulaire.
   */
  async preview(associationId: string | null, facts: unknown, body: unknown) {
    const { value, errors } = parseProfileInput(body);
    if (errors.length) throw new BadRequestException(errors.join(' '));

    let resolved: LegalAssociationFacts;
    if (associationId) {
      const assoc = await this.loadAssociation({ id: associationId });
      if (!assoc) throw new NotFoundException('Association introuvable.');
      resolved = this.toFacts(assoc);
    } else {
      const parsed = parseFactsInput(facts);
      if (!parsed) throw new BadRequestException("Renseignez d'abord le nom de l'association.");
      resolved = parsed;
    }
    return this.bundle(resolved, associationId ?? '', value, null);
  }
}
