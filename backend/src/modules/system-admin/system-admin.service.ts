// backend/src/modules/system-admin/system-admin.service.ts
// v+ — 🔥 CORRIGÉ (30/12/2026) : Numéros de téléphone : indicatif du pays ajouté automatiquement, un numéro par compte.
// 🔥 MODIFIÉ (12/2026) : connexion par téléphone : l'e-mail d'un compte est devenu facultatif.
//
// v1.2 — 🆕 CONTRAT : createAssociationWithSuperAdmin() accepte un bloc facultatif `contract`
//   (type achat/location, montant, devise, périodicité, durée…). Si présent : conditions validées AVANT
//   toute écriture, contrat figé et enregistré dans la MÊME transaction que l'association, puis UN SEUL
//   e-mail au gérant (identifiant + lien mot de passe + lien de connexion + contrat à signer + PDF).
//   Sans `contract`, ou si l'envoi groupé échoue, l'ancien e-mail de bienvenue part comme avant
//   (le contrat reste à renvoyer depuis la fiche de l'association). Table pays → devise déplacée dans
//   common/utils/default-currency.util.ts (code identique).
//
// v1.1 — 🔥 getSystemDashboard() renvoie aussi logoFile.url de chaque association (logos affichés
//   dans la console Grand Chef). Aucun autre changement.
//
import { Injectable, ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import { randomBytes, createHash } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthMailerService } from '../auth/auth.mailer.service';
import { VercelProvider } from '../../domain-provisioning/providers/vercel.provider';
import { NotificationsService } from '../notifications/notifications.service';
import { normalizeDomain } from '../../common/utils/domain.util';
import { checkIdentifiers } from '../accounts/identifiers.db';
import * as bcrypt from 'bcryptjs';
import { UserRole, UserStatus, CurrencyCode, NotificationType } from '@prisma/client';
import { resolveDefaultCurrencyForCountry } from '../../common/utils/default-currency.util';
import { ContractsService, PreparedContract } from '../contracts/contracts.service';
import type { ContractTermsInput } from '../contracts/contract.types';

export interface CreateAssociationPayload {
  associationName: string;
  code: string;
  domain?: string;
  registrationNumber?: string;
  addressLine1?: string;
  postalCode?: string;
  logoFileId?: string | null;
  themeColors?: Record<string, string>;
  fontFamily?: string;
  adminFirstName: string;
  adminLastName: string;
  adminEmail: string;
  adminPhone: string;
  country?: string;
  city?: string;
  /** 🆕 Contrat Grand Chef ⇄ association (achat / location). Facultatif : absent = comportement historique. */
  contract?: ContractTermsInput | null;
}

export interface UpdatePlatformSettingsPayload {
  platformName?: string;
  contactEmail?: string;
  maintenanceMode?: boolean;
}

const PLATFORM_SETTINGS_ID = 'singleton';

// 🔥 AJOUT : durée de validité du lien "définir votre mot de passe" envoyé à
// la création — volontairement plus long que le lien "mot de passe oublié"
// (30 min), car un email de bienvenue peut être ouvert plusieurs jours après
// réception.
const WELCOME_SET_PASSWORD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// (table pays → devise déplacée dans common/utils/default-currency.util.ts)


@Injectable()
export class SystemAdminService {
  constructor(
    private prisma: PrismaService,
    private authMailer: AuthMailerService,
    private vercel: VercelProvider,
    private notifications: NotificationsService,
    private contracts: ContractsService,
  ) {}

  // 🔥 AJOUT : construit l'URL de définition de mot de passe sur le domaine
  // propre de l'association si elle en a un (même raison que le lien de
  // connexion du mail de bienvenue précédent : éviter le verrou multi-tenant
  // de AuthService.login() si l'utilisateur atterrit sur le mauvais domaine),
  // sinon repli sur FRONTEND_URL/APP_URL.
  private buildSetPasswordUrl(associationDomain: string | null | undefined, token: string): string {
    const base = associationDomain
      ? `https://${associationDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`
      : (process.env.FRONTEND_URL || process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
    return `${base}/reset-password?token=${encodeURIComponent(token)}&welcome=1`;
  }

  // 🆕 Lien de connexion (même base que le lien de définition du mot de passe).
  private buildLoginUrl(associationDomain: string | null | undefined): string {
    const base = associationDomain
      ? `https://${associationDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`
      : (process.env.FRONTEND_URL || process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
    return `${base}/login`;
  }

  async createAssociationWithSuperAdmin(data: CreateAssociationPayload) {
    const existingAsso = await this.prisma.association.findUnique({ where: { code: data.code } });
    if (existingAsso) throw new ConflictException("Ce code d'association est déjà pris.");

    const existingUser = await this.prisma.user.findUnique({ where: { email: data.adminEmail } });
    if (existingUser) throw new ConflictException("Cet email est déjà utilisé.");

    // 'NOUVELLE' : l'association n'existe pas encore, seuls les comptes de la plateforme peuvent entrer en conflit.
    const { phone: adminPhone } = await checkIdentifiers(this.prisma, {
      email: data.adminEmail,
      phone: data.adminPhone,
      associationId: 'NOUVELLE',
      countries: [data.country],
    });

    const domainName = normalizeDomain(data.domain);
    if (domainName) {
      const existingDomain = await this.prisma.association.findUnique({ where: { domainName } });
      if (existingDomain) throw new ConflictException('Ce domaine est déjà utilisé par une autre instance.');
    }

    // 🆕 Contrat : conditions validées et texte figé AVANT toute écriture (une saisie invalide
    // renvoie une erreur 400 sans rien créer).
    let preparedContract: PreparedContract | null = null;
    if (data.contract) {
      preparedContract = await this.contracts.prepare(
        {
          associationName: data.associationName,
          associationCode: data.code,
          registrationNumber: data.registrationNumber,
          addressLine1: data.addressLine1,
          postalCode: data.postalCode,
          city: data.city,
          country: data.country,
          representativeFirstName: data.adminFirstName,
          representativeLastName: data.adminLastName,
          representativeEmail: data.adminEmail,
          representativePhone: data.adminPhone,
        },
        data.contract,
        1,
      );
    }

    // 🔥 CORRECTION : ce mot de passe n'est plus jamais communiqué à
    // personne — il sert uniquement à satisfaire la contrainte NOT NULL de
    // passwordHash. Le super admin définit son vrai mot de passe via le lien
    // envoyé plus bas, sur le même flux que "mot de passe oublié".
    const randomPlaceholderPassword = randomBytes(24).toString('hex');
    const passwordHash = await bcrypt.hash(randomPlaceholderPassword, 12);

    const result = await this.prisma.$transaction(async (tx) => {
      const association = await tx.association.create({
        data: {
          name: data.associationName,
          code: data.code,
          domainName,
          country: data.country,
          city: data.city,
          addressLine1: data.addressLine1,
          postalCode: data.postalCode,
          registrationNumber: data.registrationNumber,
          logoFileId: data.logoFileId ?? undefined,
          themeColors: data.themeColors ? (data.themeColors as any) : undefined,
          fontFamily: data.fontFamily,
          defaultCurrency: resolveDefaultCurrencyForCountry(data.country),
        }
      });

      const superAdmin = await tx.user.create({
        data: {
          associationId: association.id,
          firstName: data.adminFirstName,
          lastName: data.adminLastName,
          email: data.adminEmail,
          phone: adminPhone,
          passwordHash,
          role: UserRole.SUPER_ADMIN,
          status: UserStatus.ACTIVE,
          country: data.country,
          city: data.city,
        }
      });

      // 🔥 AJOUT : token de définition de mot de passe, même mécanisme que
      // AuthService.forgotPassword() (PasswordResetToken, sha256, expiry) —
      // resetPassword() côté auth le consomme déjà sans changement nécessaire.
      const rawToken = randomBytes(32).toString('hex');
      const tokenHash = createHash('sha256').update(rawToken).digest('hex');

      await tx.passwordResetToken.create({
        data: {
          associationId: association.id,
          userId: superAdmin.id,
          tokenHash,
          expiresAt: new Date(Date.now() + WELCOME_SET_PASSWORD_TTL_MS),
        },
      });

      // 🆕 Contrat enregistré dans la même transaction (tout ou rien).
      const contract = preparedContract
        ? await this.contracts.persist(tx, preparedContract, {
            associationId: association.id,
            associationName: association.name,
            signatoryName: `${superAdmin.firstName} ${superAdmin.lastName}`.trim(),
            signatoryEmail: superAdmin.email!,
          })
        : null;

      return { association, superAdmin, rawToken, contract };
    });

    const setPasswordUrl = this.buildSetPasswordUrl(result.association.domainName, result.rawToken);

    // 🆕 Envoi groupé : accès + contrat dans UN SEUL e-mail.
    let contractEmailed = false;
    if (result.contract && preparedContract) {
      try {
        await this.contracts.sendWelcomeBundle({
          contractId: result.contract.id,
          rawToken: preparedContract.rawToken,
          firstName: result.superAdmin.firstName,
          associationName: result.association.name,
          loginUrl: this.buildLoginUrl(result.association.domainName),
          setPasswordUrl,
        });
        contractEmailed = true;
      } catch (bundleErr) {
        console.error(`Échec de l'envoi groupé accès + contrat à ${result.superAdmin.email}`, bundleErr);
        await this.notifications.notifySystemAdmins(
          `Le contrat ${result.contract.reference} de "${result.association.name}" n'a pas pu être envoyé avec les accès (${bundleErr instanceof Error ? bundleErr.message : 'erreur inconnue'}). Les accès partent seuls ; renvoyez le contrat depuis la fiche de l'association.`,
          NotificationType.SYSTEM_ALERT,
        );
      }
    }

    if (!contractEmailed) {
      try {
        await this.authMailer.sendWelcomeSetPasswordEmail({
          to: result.superAdmin.email!,
          firstName: result.superAdmin.firstName,
          associationName: result.association.name,
          setPasswordUrl,
        });
      } catch (mailErr) {
        console.error(`Échec de l'envoi de l'email de bienvenue à ${result.superAdmin.email}`, mailErr);
        await this.notifications.notifySystemAdmins(
          `Échec de l'envoi de l'email de bienvenue pour "${result.association.name}" (${result.superAdmin.email}) : ${mailErr instanceof Error ? mailErr.message : 'erreur inconnue'}`,
          NotificationType.SYSTEM_ALERT,
        );
      }
    }

    return {
      message: 'Association et Super Admin créés avec succès.',
      associationId: result.association.id,
      // 🆕 (champ supplémentaire : les anciens clients l'ignorent)
      contract: result.contract
        ? { id: result.contract.id, reference: result.contract.reference, status: result.contract.status, emailed: contractEmailed }
        : null,
    };
  }

  async getSystemDashboard() {
    const [totalAssociations, totalUsers, associations] = await Promise.all([
      this.prisma.association.count(),
      this.prisma.user.count(),
      this.prisma.association.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          code: true,
          isActive: true,
          domainName: true,
          createdAt: true,
          logoFile: { select: { url: true } },
          _count: {
            select: { users: true, antennas: true }
          }
        }
      })
    ]);

    return {
      stats: { totalAssociations, totalUsers },
      associations
    };
  }

  async getAssociationById(id: string) {
    return this.prisma.association.findUnique({
      where: { id },
      include: {
        logoFile: { select: { id: true, url: true } },
        _count: {
          select: { users: true, antennas: true }
        }
      }
    });
  }

  async updateAssociationDetails(id: string, data: {
    name?: string;
    code?: string;
    domainName?: string;
    logoFileId?: string | null;
    themeColors?: Record<string, string>;
    fontFamily?: string;
    defaultCurrency?: string;
  }) {
    const assoc = await this.prisma.association.findUnique({ where: { id } });
    if (!assoc) throw new NotFoundException('Association introuvable.');

    let normalizedCode: string | undefined;
    if (data.code) {
      normalizedCode = data.code.toUpperCase().replace(/\s/g, '');
      if (normalizedCode !== assoc.code) {
        const existing = await this.prisma.association.findUnique({ where: { code: normalizedCode } });
        if (existing) throw new ConflictException("Ce code d'association est déjà utilisé par une autre instance.");
      }
    }

    let domainName: string | null | undefined;
    if (data.domainName !== undefined) {
      domainName = normalizeDomain(data.domainName);
      if (domainName) {
        const existingDomain = await this.prisma.association.findFirst({
          where: { domainName, id: { not: id } },
        });
        if (existingDomain) throw new ConflictException('Ce domaine est déjà utilisé par une autre instance.');
      }
    }

    let defaultCurrency: CurrencyCode | undefined;
    if (data.defaultCurrency !== undefined) {
      if (!Object.values(CurrencyCode).includes(data.defaultCurrency as CurrencyCode)) {
        throw new BadRequestException(`Devise invalide : ${data.defaultCurrency}`);
      }
      defaultCurrency = data.defaultCurrency as CurrencyCode;
    }

    return this.prisma.association.update({
      where: { id },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(normalizedCode ? { code: normalizedCode } : {}),
        ...(domainName !== undefined ? { domainName } : {}),
        ...(data.logoFileId !== undefined ? { logoFileId: data.logoFileId } : {}),
        ...(data.themeColors !== undefined ? { themeColors: data.themeColors as any } : {}),
        ...(data.fontFamily !== undefined ? { fontFamily: data.fontFamily } : {}),
        ...(defaultCurrency !== undefined ? { defaultCurrency } : {}),
      }
    });
  }

  async updateAssociationStatus(id: string, isActive: boolean) {
    await this.prisma.association.update({
      where: { id },
      data: { isActive }
    });
    return { message: `Instance ${isActive ? 'activée' : 'suspendue'} avec succès.` };
  }

  async getAuditLogs() {
    const logs = await this.prisma.auditLog.findMany({
      take: 100,
      orderBy: { createdAt: 'desc' },
      include: {
        actorUser: { select: { firstName: true, lastName: true } },
        association: { select: { name: true } }
      }
    });

    return logs.map(log => ({
      id: log.id,
      action: log.action,
      entity: log.entity,
      entityId: log.entityId,
      userId: log.actorUserId,
      userName: log.actorUser ? `${log.actorUser.firstName} ${log.actorUser.lastName}` : 'Système',
      associationName: log.association?.name || 'Plateforme',
      details: log.details,
      ipAddress: log.ipAddress,
      createdAt: log.createdAt.toISOString(),
    }));
  }

  async deleteAssociation(id: string) {
    const association = await this.prisma.association.findUnique({ where: { id } });
    if (!association) throw new NotFoundException('Association introuvable.');

    if (association.domainName) {
      try {
        await this.vercel.removeDomain(association.domainName);
        await this.vercel.removeDomain(`www.${association.domainName}`);
      } catch (err) {
        console.error(`Échec du détachement du domaine Vercel ${association.domainName}`, err);
      }
    }

    await this.prisma.association.delete({ where: { id } });

    return { message: `L'association ${association.name} a été détruite définitivement.` };
  }

  async getPlatformSettings() {
    const settings = await this.prisma.platformSetting.upsert({
      where: { id: PLATFORM_SETTINGS_ID },
      update: {},
      create: { id: PLATFORM_SETTINGS_ID },
    });

    return {
      platformName: settings.platformName,
      contactEmail: settings.contactEmail,
      maintenanceMode: settings.maintenanceMode,
    };
  }

  async updatePlatformSettings(data: UpdatePlatformSettingsPayload) {
    const settings = await this.prisma.platformSetting.upsert({
      where: { id: PLATFORM_SETTINGS_ID },
      update: {
        ...(data.platformName !== undefined ? { platformName: data.platformName } : {}),
        ...(data.contactEmail !== undefined ? { contactEmail: data.contactEmail } : {}),
        ...(data.maintenanceMode !== undefined ? { maintenanceMode: data.maintenanceMode } : {}),
      },
      create: {
        id: PLATFORM_SETTINGS_ID,
        ...(data.platformName !== undefined ? { platformName: data.platformName } : {}),
        ...(data.contactEmail !== undefined ? { contactEmail: data.contactEmail } : {}),
        ...(data.maintenanceMode !== undefined ? { maintenanceMode: data.maintenanceMode } : {}),
      },
    });

    return {
      message: 'Paramètres de la plateforme mis à jour avec succès.',
      platformName: settings.platformName,
      contactEmail: settings.contactEmail,
      maintenanceMode: settings.maintenanceMode,
    };
  }
}