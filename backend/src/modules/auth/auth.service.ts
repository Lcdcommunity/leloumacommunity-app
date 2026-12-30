//backend/src/modules/auth/auth.service.ts
// v1.5 — 🆕 createPasswordResetLink() : le même lien sert à l'e-mail et à WhatsApp.
//
// v1.3 — 🔥 CORRIGÉ : GET /auth/me ne renvoyait que associationName / associationLogo alors que le web attend un
//   objet `association` (en-tête, menus, popup de bienvenue) : le nom manquait sur le popup et le logo dans le menu
//   latéral. L'objet est ajouté ; les anciens champs sont conservés.
//
// v1.2 — 🔒 AJOUTÉ (sécurité) : blocage temporaire du compte après N échecs de
//   connexion (défaut 5). Utilise les colonnes DÉJÀ présentes de
//   UserSecuritySetting (failedLoginCount, lastFailedLoginAt, lockedUntil) :
//   aucune migration. Paramètres (variables d'environnement, tous facultatifs) :
//   LOGIN_MAX_FAILED_ATTEMPTS (5), LOGIN_LOCK_MINUTES (15),
//   LOGIN_FAILURE_WINDOW_MINUTES (15 : des échecs plus anciens ne comptent plus),
//   LOGIN_LOCKOUT_ENABLED=false (coupe-circuit). Compte bloqué ⇒ HTTP 429 avec
//   le délai restant. Le compteur est remis à zéro à la première connexion
//   réussie et à la réinitialisation du mot de passe (qui débloque aussi le
//   compte). Pendant le blocage les tentatives ne sont plus comparées au mot de
//   passe et ne prolongent pas le blocage.
//
// v1.1 — 🔥 CORRIGÉ (sécurité) : login() répondait immédiatement quand l'e-mail
//   n'existait pas, mais passait ~250 ms dans bcrypt quand il existait : en
//   mesurant le temps de réponse, on pouvait lister les adresses e-mail
//   inscrites. Si l'utilisateur est introuvable, une comparaison bcrypt factice
//   (même coût) est exécutée avant de répondre « Identifiants invalides ».
//
// v1.4 — 🆕 Connexion par e-mail OU téléphone ; mot de passe provisoire (donné par un admin) à remplacer avant
//   toute session (POST /auth/first-password).
//
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthTokensService } from './auth.tokens.service';
import { AuthMailerService } from './auth.mailer.service';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { LogoutDto } from './dto/logout.dto';
import { LoginDto } from './dto/login.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType, User } from '@prisma/client';
import { FirstPasswordDto } from './dto/first-password.dto';
import { isEmailIdentifier } from '../accounts/identifiers';
import { findUsersByPhone } from '../accounts/identifiers.db';

@Injectable()
export class AuthService {
  /** Hash factice (coût 12, comme les mots de passe réels) pour égaliser les temps de réponse. */
  private dummyHashPromise: Promise<string> | null = null;

  private getDummyHash(): Promise<string> {
    if (!this.dummyHashPromise) {
      this.dummyHashPromise = bcrypt.hash(randomBytes(16).toString('hex'), 12);
    }
    return this.dummyHashPromise;
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly tokens: AuthTokensService,
    private readonly authMailer: AuthMailerService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Hachage SHA256 pour les tokens de sécurité
   */
  private sha256(input: string): string {
    return createHash('sha256').update(input).digest('hex');
  }

  /**
   * Nettoyeur de domaine "Intelligent"
   * Supprime le protocole, les "www." et les slashes pour une comparaison fiable
   */
  private normalizeUrl(url: string): string {
    if (!url) return '';
    return url
      .toLowerCase()
      .trim()
      .replace(/^https?:\/\//, '') // Supprime http:// ou https://
      .replace(/^www\./, '')       // Supprime www.
      .replace(/\/+$/, '');        // Supprime le slash final
  }

  /**
   * Récupère l'URL de base du frontend avec fallback sécurisé
   */
  private getFrontendBaseUrl(): string {
    const raw =
      this.config.get<string>('FRONTEND_URL') ||
      process.env.FRONTEND_URL ||
      this.config.get<string>('APP_URL') ||
      process.env.APP_URL;

    if (raw && raw.trim().length > 0) {
      return raw.trim().replace(/\/+$/, '');
    }

    if (process.env.NODE_ENV !== 'production') {
      return 'http://localhost:3000';
    }

    throw new BadRequestException(
      'Configuration manquante : FRONTEND_URL ou APP_URL est requis en production.',
    );
  }

  // 🔥 AJOUT : même logique que super-admin.service.ts::createAntennaAdmin()
  // pour l'email de bienvenue — priorité au domaine personnalisé de
  // l'association (ex. ajvk.site), repli sur FRONTEND_URL/APP_URL
  // uniquement si l'association n'a pas de domaine propre (ou compte sans
  // association, ex. SYSTEM_ADMIN).
  private getAssociationBaseUrl(associationDomain?: string | null): string {
    if (associationDomain) {
      return `https://${this.normalizeUrl(associationDomain)}`;
    }
    return this.getFrontendBaseUrl();
  }

  /**
   * Récupère le profil complet de l'utilisateur actuel
   */
  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        association: {
          include: { logoFile: true }
        },
        memberships: {
          where: { isPrimary: true },
          include: { antenna: true },
        },
        adminAssignments: {
          where: { isActive: true },
          include: { antenna: true },
        },
        profilePhoto: true,
      },
    });

    if (!user) throw new NotFoundException('Utilisateur introuvable');

    const photoUrl = user.profilePhoto?.url ?? null;
    const primaryAntenna = user.memberships?.[0]?.antenna ?? user.adminAssignments?.[0]?.antenna ?? null;

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      status: user.status,
      associationId: user.associationId,
      associationName: user.association?.name,
      associationLogo: user.association?.logoFile?.url ?? null,
      association: user.association
        ? {
            id: user.association.id,
            name: user.association.name,
            logoUrl: user.association.logoFile?.url ?? null,
          }
        : null,
      avatarUrl: photoUrl,
      profilePhotoUrl: photoUrl,
      antenna: primaryAntenna,
    };
  }

  // ── Blocage après échecs de connexion ─────────────────────────────────────
  private envInt(name: string, fallback: number, min: number, max: number): number {
    const raw = Number(this.config.get<string>(name));
    if (!Number.isFinite(raw) || raw < min) return fallback;
    return Math.min(Math.floor(raw), max);
  }

  private get lockoutEnabled(): boolean {
    return String(this.config.get<string>('LOGIN_LOCKOUT_ENABLED') ?? 'true').toLowerCase() !== 'false';
  }

  private get lockoutPolicy() {
    return {
      maxAttempts: this.envInt('LOGIN_MAX_FAILED_ATTEMPTS', 5, 1, 100),
      lockMs: this.envInt('LOGIN_LOCK_MINUTES', 15, 1, 24 * 60) * 60_000,
      windowMs: this.envInt('LOGIN_FAILURE_WINDOW_MINUTES', 15, 1, 24 * 60) * 60_000,
    };
  }

  private lockedException(lockedUntil: Date): HttpException {
    const minutes = Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 60_000));
    return new HttpException(
      `Trop de tentatives de connexion échouées. Compte bloqué temporairement : réessaie dans ${minutes} minute${minutes > 1 ? 's' : ''}, ou réinitialise ton mot de passe.`,
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  /**
   * Enregistre un échec de connexion. Retourne la date de fin de blocage si ce
   * échec vient de déclencher le blocage, sinon null.
   */
  private async registerFailedLogin(
    userId: string,
    current: { lastFailedLoginAt: Date | null; lockedUntil: Date | null } | null,
  ): Promise<Date | null> {
    const { maxAttempts, lockMs, windowMs } = this.lockoutPolicy;
    const now = new Date();

    const lockExpired = !!current?.lockedUntil && current.lockedUntil <= now;
    const stale =
      !current?.lastFailedLoginAt || now.getTime() - current.lastFailedLoginAt.getTime() > windowMs;

    const row = await this.prisma.userSecuritySetting.upsert({
      where: { userId },
      create: { userId, failedLoginCount: 1, lastFailedLoginAt: now },
      update:
        stale || lockExpired
          ? { failedLoginCount: 1, lastFailedLoginAt: now, lockedUntil: null }
          : { failedLoginCount: { increment: 1 }, lastFailedLoginAt: now },
    });

    if (row.failedLoginCount >= maxAttempts) {
      const lockedUntil = new Date(now.getTime() + lockMs);
      await this.prisma.userSecuritySetting.update({
        where: { userId },
        data: { lockedUntil },
      });
      console.warn(`[Auth-Lockout] Compte ${userId} bloqué jusqu'à ${lockedUntil.toISOString()} (${row.failedLoginCount} échecs).`);
      return lockedUntil;
    }
    return null;
  }

  private async clearFailedLogins(userId: string): Promise<void> {
    await this.prisma.userSecuritySetting.updateMany({
      where: {
        userId,
        OR: [{ failedLoginCount: { gt: 0 } }, { lockedUntil: { not: null } }],
      },
      data: { failedLoginCount: 0, lockedUntil: null, lastFailedLoginAt: null },
    });
  }

  /**
   * Connexion sécurisée avec barrière anti-spoofing intelligente
   */
  async login(
    dto: LoginDto,
    meta?: { userAgent?: string; ipAddress?: string; tenantDomain?: string },
  ) {
    const identifier = this.readIdentifier(dto.identifier, dto.email);
    const user = await this.verifyCredentials(identifier, dto.password, meta);

    // Mot de passe provisoire : aucune session tant qu'il n'est pas remplacé.
    if (user.tempPasswordExpiresAt) {
      return { passwordChangeRequired: true as const, firstName: user.firstName };
    }

    return this.openSession(user, meta);
  }

  /** Remplace le mot de passe provisoire (donné par un admin) puis ouvre la session. */
  async firstPassword(
    dto: FirstPasswordDto,
    meta?: { userAgent?: string; ipAddress?: string; tenantDomain?: string },
  ) {
    const identifier = this.readIdentifier(dto.identifier);
    const user = await this.verifyCredentials(identifier, dto.temporaryPassword, meta);

    if (!user.tempPasswordExpiresAt) {
      throw new BadRequestException("Ce compte n'a pas de mot de passe provisoire. Connectez-vous normalement.");
    }
    if (dto.newPassword.trim().toUpperCase() === dto.temporaryPassword.trim().toUpperCase()) {
      throw new BadRequestException('Choisissez un mot de passe différent du mot de passe provisoire.');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 12);
    // Conditionné au provisoire encore en place : un double envoi ne passe qu'une fois.
    const changed = await this.prisma.user.updateMany({
      where: { id: user.id, passwordHash: user.passwordHash },
      data: { passwordHash, tempPasswordExpiresAt: null },
    });
    if (changed.count !== 1) {
      throw new ConflictException('Mot de passe déjà modifié. Reconnectez-vous.');
    }

    return this.openSession(user, meta);
  }

  private readIdentifier(identifier?: string, email?: string): string {
    const value = String(identifier || email || '').trim();
    if (!value) throw new BadRequestException('Indiquez votre e-mail ou votre numéro de téléphone.');
    return value;
  }

  /** Espace visité (domaine de l'association) : restreint la recherche par téléphone. */
  private async associationIdForDomain(tenantDomain?: string): Promise<string | null> {
    if (!tenantDomain) return null;
    const domain = this.normalizeUrl(tenantDomain.split(':')[0]);
    if (!domain || domain === 'localhost' || domain === '127.0.0.1') return null;
    const association = await this.prisma.association.findFirst({
      where: { domainName: { in: [domain, `www.${domain}`], mode: 'insensitive' } },
      select: { id: true },
    });
    return association?.id ?? null;
  }

  private async findCandidates(identifier: string, tenantDomain?: string): Promise<User[]> {
    if (isEmailIdentifier(identifier)) {
      const user = await this.prisma.user.findUnique({ where: { email: identifier.toLowerCase() } });
      return user ? [user] : [];
    }
    const associationId = await this.associationIdForDomain(tenantDomain);
    return (await findUsersByPhone(this.prisma, identifier, associationId)).slice(0, 5);
  }

  /** Identifiant + mot de passe + blocage + statut + domaine. Commun à la connexion et au premier mot de passe. */
  private async verifyCredentials(
    identifier: string,
    password: string,
    meta?: { tenantDomain?: string },
  ): Promise<User> {
    const candidates = await this.findCandidates(identifier, meta?.tenantDomain);

    // 1. Vérification existence utilisateur (temps de réponse égalisé : une
    //    comparaison bcrypt factice est faite même si l'identifiant est inconnu)
    if (candidates.length === 0) {
      await bcrypt.compare(password, await this.getDummyHash());
      throw new UnauthorizedException('Identifiants invalides');
    }

    // 2. 🔒 + 3. Blocage puis mot de passe. Plusieurs comptes peuvent partager un numéro (famille) : le mot de
    //    passe désigne le bon.
    const lockoutEnabled = this.lockoutEnabled;
    let user: User | null = null;
    let locked: Date | null = null;
    const failed: Array<{ id: string; security: { failedLoginCount: number; lastFailedLoginAt: Date | null; lockedUntil: Date | null } | null }> = [];

    for (const candidate of candidates) {
      const security = lockoutEnabled
        ? await this.prisma.userSecuritySetting.findUnique({
            where: { userId: candidate.id },
            select: { failedLoginCount: true, lastFailedLoginAt: true, lockedUntil: true },
          })
        : null;

      if (security?.lockedUntil && security.lockedUntil > new Date()) {
        locked = security.lockedUntil;
        continue;
      }

      let valid = await bcrypt.compare(password, candidate.passwordHash);
      // Un mot de passe provisoire recopié en minuscules reste accepté.
      if (!valid && candidate.tempPasswordExpiresAt && password.trim().toUpperCase() !== password) {
        valid = await bcrypt.compare(password.trim().toUpperCase(), candidate.passwordHash);
      }
      if (!valid) {
        failed.push({ id: candidate.id, security });
        continue;
      }

      user = candidate;
      if (lockoutEnabled && security && (security.failedLoginCount > 0 || security.lockedUntil)) {
        await this.clearFailedLogins(candidate.id).catch(() => undefined);
      }
      break;
    }

    if (!user) {
      if (lockoutEnabled) {
        for (const f of failed) {
          const lockedUntil = await this.registerFailedLogin(f.id, f.security).catch((e) => {
            console.error('[Auth-Lockout] enregistrement impossible', e);
            return null;
          });
          if (lockedUntil) locked = lockedUntil;
        }
      }
      if (locked) throw this.lockedException(locked);
      throw new UnauthorizedException('Identifiants invalides');
    }

    if (user.tempPasswordExpiresAt && user.tempPasswordExpiresAt <= new Date()) {
      throw new UnauthorizedException(
        'Ce mot de passe provisoire a expiré. Demandez-en un nouveau à un administrateur.',
      );
    }

    // 4. Vérification statut du compte
    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException(
        "Votre compte n'est pas actif ou en attente de validation.",
      );
    }

    // 5. 🔒 Association active + verrouillage de domaine (multi-tenant).
    // SYSTEM_ADMIN est exempté : il opère au niveau plateforme, pas rattaché
    // à une seule instance.
    if (user.role !== 'SYSTEM_ADMIN' && user.associationId) {
      const userAssociation = await this.prisma.association.findUnique({
        where: { id: user.associationId },
        select: { isActive: true, domainName: true },
      });

      // La suspension d'une instance doit bloquer la connexion, qu'un header
      // de domaine soit présent ou non — indépendant du contrôle ci-dessous.
      if (userAssociation && !userAssociation.isActive) {
        throw new UnauthorizedException('Cette instance a été suspendue.');
      }

      if (meta?.tenantDomain && userAssociation?.domainName) {
        // Normalisation du domaine reçu (ex: "www.leloumacommunity.com:3000" -> "leloumacommunity.com")
        const requestDomain = this.normalizeUrl(meta.tenantDomain.split(':')[0]);
        const dbDomain = this.normalizeUrl(userAssociation.domainName);

        // Autorisation si on est en local ou si les domaines normalisés correspondent
        const isLocal = requestDomain === 'localhost' || requestDomain === '127.0.0.1';

        if (!isLocal && dbDomain !== requestDomain) {
          // Log de sécurité utile dans la console de Render
          console.warn(`[Auth-Blocked] Tentative de connexion hors domaine. Attendu: ${dbDomain}, Reçu: ${requestDomain}`);
          throw new UnauthorizedException('Identifiants invalides pour cet espace.');
        }
      }
    }

    return user;
  }

  private async openSession(user: User, meta?: { userAgent?: string; ipAddress?: string }) {
    const tokens = await this.tokens.issueLoginTokens(
      {
        id: user.id,
        associationId: user.associationId,
        role: user.role,
        status: user.status,
        email: user.email,
      },
      meta,
    );

    return {
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        firstName: user.firstName,
        lastName: user.lastName,
      },
    };
  }

  async refresh(
    dto: RefreshTokenDto,
    meta?: { userAgent?: string; ipAddress?: string },
  ) {
    if (!dto.refreshToken) {
      throw new UnauthorizedException('Refresh token requis');
    }

    // rotateRefreshToken() relit l'utilisateur en base à CHAQUE appel (via
    // `include: { user: true }` sur la session, requête live sans cache) et
    // rejette déjà les comptes non ACTIVE. rotated.user.role / .status sont
    // donc toujours à jour — une démotion ou une suspension est reflétée dès
    // le prochain refresh, pas besoin de relire l'utilisateur une 2e fois ici.
    const rotated = await this.tokens.rotateRefreshToken(dto.refreshToken, meta);
    const accessToken = await this.tokens.signAccessToken(rotated.user);

    return {
      accessToken,
      refreshToken: rotated.newRefreshToken,
      refreshTokenExpiresAt: rotated.refreshExpiresAt,
    };
  }

  async logout(currentUserId: string, dto: LogoutDto) {
    if (dto.logoutAll) {
      const count = await this.tokens.revokeAllUserSessions(currentUserId);
      return { revokedSessions: count, mode: 'all' as const };
    }

    if (dto.refreshToken) {
      await this.tokens.revokeRefreshToken(dto.refreshToken);
      return { revokedSessions: 1, mode: 'single' as const };
    }

    const count = await this.tokens.revokeAllUserSessions(currentUserId);
    return { revokedSessions: count, mode: 'all-fallback' as const };
  }

  /**
   * Lien de réinitialisation à usage unique (les précédents sont annulés). Il pointe vers le domaine de
   * l'association du membre. Partagé par « Mot de passe oublié » (e-mail) et par WhatsApp.
   */
  async createPasswordResetLink(userId: string): Promise<{ url: string; ttlMinutes: number }> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, associationId: true, association: { select: { domainName: true } } },
    });
    const rawToken = randomBytes(32).toString('hex');
    const ttlMinutes = Number(this.config.get('auth.passwordResetTokenTtlMinutes') ?? 30);

    await this.prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    await this.prisma.passwordResetToken.create({
      data: {
        associationId: user.associationId,
        userId: user.id,
        tokenHash: this.sha256(rawToken),
        expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
      },
    });

    const front = this.getAssociationBaseUrl(user.association?.domainName);
    return { url: `${front}/reset-password?token=${encodeURIComponent(rawToken)}`, ttlMinutes };
  }

  async forgotPassword(dto: ForgotPasswordDto, tenantDomain?: string) {
    const identifier = this.readIdentifier(dto.identifier, dto.email);

    // Par téléphone : le lien part vers l'e-mail du compte, seulement s'il n'y a AUCUNE ambiguïté (un numéro
    // partagé ne doit pas envoyer le lien d'un proche).
    const candidates = await this.findCandidates(identifier, tenantDomain);
    const user =
      candidates.length === 1 && candidates[0].email
        ? await this.prisma.user.findUnique({
            where: { id: candidates[0].id },
            include: { association: { include: { logoFile: true } } },
          })
        : null;

    const generic = {
      success: true,
      message:
        'Si un compte avec une adresse e-mail correspond, un lien a été envoyé. Sans e-mail, demandez un mot de passe provisoire à un administrateur.',
    };

    if (!user || user.status === 'REJECTED' || user.status === 'DELETED') {
      return generic;
    }

    const { url: resetUrl } = await this.createPasswordResetLink(user.id);

    // Le token existe déjà en base à ce stade. Un incident SMTP ne doit ni
    // casser la réponse générique anti-énumération, ni la transformer en
    // signal indirect — on log et on renvoie quand même `generic`.
    try {
      await this.authMailer.sendPasswordResetEmail({
        to: user.email!, // filtré plus haut : seuls les comptes avec e-mail
        resetUrl,
        appName: user.association?.name || 'Lélouma Community',
        logoUrl: user.association?.logoFile?.url,
      });
    } catch (mailErr) {
      console.error(`Échec de l'envoi de l'email de réinitialisation à ${user.email}`, mailErr);
    }

    return generic;
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = this.sha256(dto.token);
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (!record || record.usedAt || record.expiresAt <= new Date()) {
      throw new BadRequestException('Token de réinitialisation invalide ou expiré');
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 12);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash, tempPasswordExpiresAt: null },
      });

      await tx.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });

      await tx.refreshTokenSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      // Le mot de passe vient d'être réinitialisé via un lien (e-mail ou WhatsApp) :
      // on lève le blocage éventuel (échecs de connexion).
      await tx.userSecuritySetting.updateMany({
        where: { userId: record.userId },
        data: { failedLoginCount: 0, lockedUntil: null, lastFailedLoginAt: null },
      });
    });

    await this.notifications.createForUser({
      associationId: record.associationId,
      userId: record.userId,
      message: 'Votre mot de passe a été modifié avec succès.',
      type: NotificationType.SYSTEM_ALERT,
      title: 'Sécurité : Mot de passe modifié',
    });

    return { success: true };
  }
}