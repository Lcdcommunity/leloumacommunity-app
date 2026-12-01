//backend/src/modules/auth/auth.service.ts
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
import {
  BadRequestException,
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
import { NotificationType } from '@prisma/client';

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
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
    });

    // 1. Vérification existence utilisateur (temps de réponse égalisé : une
    //    comparaison bcrypt factice est faite même si l'e-mail est inconnu)
    if (!user) {
      await bcrypt.compare(dto.password, await this.getDummyHash());
      throw new UnauthorizedException('Identifiants invalides');
    }

    // 2. 🔒 Compte temporairement bloqué ? (trop d'échecs récents)
    const lockoutEnabled = this.lockoutEnabled;
    const security = lockoutEnabled
      ? await this.prisma.userSecuritySetting.findUnique({
          where: { userId: user.id },
          select: { failedLoginCount: true, lastFailedLoginAt: true, lockedUntil: true },
        })
      : null;

    if (security?.lockedUntil && security.lockedUntil > new Date()) {
      throw this.lockedException(security.lockedUntil);
    }

    // 3. Vérification mot de passe
    const isPasswordValid = await bcrypt.compare(
      dto.password,
      user.passwordHash,
    );

    if (!isPasswordValid) {
      if (lockoutEnabled) {
        const lockedUntil = await this.registerFailedLogin(user.id, security).catch((e) => {
          console.error('[Auth-Lockout] enregistrement impossible', e);
          return null;
        });
        if (lockedUntil) throw this.lockedException(lockedUntil);
      }
      throw new UnauthorizedException('Identifiants invalides');
    }

    if (lockoutEnabled && security && (security.failedLoginCount > 0 || security.lockedUntil)) {
      await this.clearFailedLogins(user.id).catch(() => undefined);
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

    // 6. Génération des tokens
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

  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
      include: { association: { include: { logoFile: true } } }
    });

    const generic = {
      success: true,
      message: 'Si un compte existe avec cet email, un lien a été envoyé.',
    };

    if (!user || user.status === 'REJECTED' || user.status === 'DELETED') {
      return generic;
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.sha256(rawToken);
    const ttlMinutes = Number(this.config.get('auth.passwordResetTokenTtlMinutes') ?? 30);
    const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);

    await this.prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    await this.prisma.passwordResetToken.create({
      data: {
        associationId: user.associationId,
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    // 🔥 CORRIGÉ : utilisait getFrontendBaseUrl() (FRONTEND_URL/APP_URL —
    // domaine GLOBAL de la plateforme, dkmoney.store), quelle que soit
    // l'association du membre. Un membre de ajvk.site recevait donc un
    // lien de réinitialisation pointant vers dkmoney.store au lieu de son
    // propre domaine. Corrigé pour utiliser en priorité
    // user.association.domainName, exactement comme
    // super-admin.service.ts::createAntennaAdmin() le fait déjà pour
    // l'email de bienvenue.
    const front = this.getAssociationBaseUrl(user.association?.domainName);
    const resetUrl = `${front}/reset-password?token=${encodeURIComponent(rawToken)}`;

    // Le token existe déjà en base à ce stade. Un incident SMTP ne doit ni
    // casser la réponse générique anti-énumération, ni la transformer en
    // signal indirect — on log et on renvoie quand même `generic`.
    try {
      await this.authMailer.sendPasswordResetEmail({
        to: user.email,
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
        data: { passwordHash },
      });

      await tx.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });

      await tx.refreshTokenSession.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      // Le mot de passe vient d'être réinitialisé via un lien reçu par e-mail :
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