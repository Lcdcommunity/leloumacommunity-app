// backend/src/modules/whatsapp/whatsapp.service.ts
// v+ — 🆕 Rattrapage facultatif des mois d'avant l'inscription (`coversPriorMonths`, cf. contribution-lateness.util.ts).
//
// v1.2 — 🆕 « cotisation » : le membre reçoit ses mois à régler (mêmes règles de numéro exact et de calcul du
//   retard que le reste de l'application).
//
// v1.1 — 🔥 CORRIGÉ : le lien de réinitialisation exige une correspondance EXACTE du numéro (indicatif compris) ;
//   la comparaison souple de la connexion aurait pu l'envoyer au même numéro d'un autre pays.
//
// v1.0 — 🆕 Traite les messages WhatsApp reçus et répond. La réponse part dans la fenêtre de 24 h ouverte par le
//   message du membre (tarif Meta « service » : 1 000 réponses gratuites par mois et par numéro depuis le 1/10/2026).
//
import { Injectable, Logger } from '@nestjs/common';
import { ContributionPurpose, ContributionStatus, User, UserRole, UserStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { findUsersByPhone } from '../accounts/identifiers.db';
import { resolveList, settingKey } from '../form-lists/form-lists-policy';
import { LATE_SETTING_KEY, resolveLateSettings } from '../late-reminders/late-reminders-policy';
import { buildCoveredMonths, lateMonthList, paidUntil } from '../../common/utils/contribution-lateness.util';
import {
  InboundMessage,
  WhatsappConfig,
  detectIntent,
  domainsIn,
  duesMessage,
  isPhoneVerified,
  ownsNumber,
  readMessages,
  verifyCode,
  verifyLink,
  whatsappConfig,
} from './whatsapp.policy';

const REPLIES_PER_HOUR = 5;
const RESET_COOLDOWN_MS = 60_000;
const MEMORY_MAX = 2000;

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger('WhatsApp');
  /** Messages déjà traités (Meta les renvoie en cas de doute) et réponses récentes par numéro. */
  private readonly seen = new Set<string>();
  private readonly replies = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  async myNumber(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { phone: true, phoneVerifiedDigits: true } });
    const verified = isPhoneVerified(user?.phone, user?.phoneVerifiedDigits);
    return {
      enabled: whatsappConfig() !== null,
      hasPhone: !!user?.phone,
      verified,
      url: !verified && user?.phone ? verifyLink(userId) : null,
    };
  }

  async receive(body: unknown): Promise<void> {
    const config = whatsappConfig();
    if (!config) return;
    for (const message of readMessages(body)) {
      if (message.id && this.seen.has(message.id)) continue;
      if (this.seen.size >= MEMORY_MAX) this.seen.clear();
      if (message.id) this.seen.add(message.id);
      // Une erreur sur un message ne doit pas faire rejouer tout le lot par Meta.
      await this.handle(config, message).catch((e) =>
        this.logger.error(`Message de …${message.from.slice(-4)} non traité : ${(e as Error).message}`),
      );
    }
  }

  private async handle(config: WhatsappConfig, message: InboundMessage): Promise<void> {
    const intent = detectIntent(message.text, config.prefix);
    if (!intent) return;

    const users = (await findUsersByPhone(this.prisma, `+${message.from}`)).filter(
      (u) => u.status !== UserStatus.REJECTED && u.status !== UserStatus.DELETED,
    );

    if (intent.type === 'verify') {
      const user = users.find((u) => verifyCode(u.id, config) === intent.code);
      if (!user) {
        await this.reply(config, message.from, "Ce code ne correspond à aucun compte avec ce numéro. Envoyez-le depuis le WhatsApp du numéro indiqué à l'inscription.");
        return;
      }
      await this.prisma.user.update({ where: { id: user.id }, data: { phoneVerifiedDigits: message.from } });
      await this.reply(config, message.from, `✅ Merci ${user.firstName}, votre numéro est vérifié.`);
      return;
    }

    // Mot de passe oublié ou cotisation. Plusieurs associations : le domaine cité dans le message départage.
    // Ici le numéro vaut preuve d'identité (pas de mot de passe) : correspondance exacte obligatoire.
    let candidates = await this.exactOwners(users, message.from);
    const domains = domainsIn(message.text);
    if (candidates.length > 1 && domains.length) {
      const associations = await this.prisma.association.findMany({
        where: { id: { in: candidates.map((u) => u.associationId).filter(Boolean) as string[] } },
        select: { id: true, domainName: true },
      });
      const wanted = new Set(
        associations.filter((a) => a.domainName && domains.includes(a.domainName.toLowerCase().replace(/^www\./, ''))).map((a) => a.id),
      );
      if (wanted.size) candidates = candidates.filter((u) => u.associationId && wanted.has(u.associationId));
    }
    if (candidates.length === 0) {
      await this.reply(config, message.from, "Aucun compte n'utilise exactement ce numéro (indicatif compris). Contactez un administrateur de votre association.");
      return;
    }
    // Numéro partagé : il appartient en propre au compte sans e-mail ; sinon on ne devine pas.
    const phoneOnly = candidates.filter((u) => !u.email);
    const user = candidates.length === 1 ? candidates[0] : phoneOnly.length === 1 ? phoneOnly[0] : null;
    if (!user) {
      await this.reply(config, message.from, 'Plusieurs comptes utilisent ce numéro. Connectez-vous avec votre e-mail sur le site de votre association.');
      return;
    }
    if (intent.type === 'dues') {
      await this.replyDues(config, message.from, user);
      return;
    }
    // Les comptes d'administration ne se récupèrent que par e-mail.
    if (user.role !== UserRole.MEMBER) {
      await this.reply(config, message.from, 'Pour un compte administrateur, utilisez « Mot de passe oublié » avec votre e-mail.');
      return;
    }

    const recent = await this.prisma.passwordResetToken.findFirst({
      where: { userId: user.id, usedAt: null, createdAt: { gt: new Date(Date.now() - RESET_COOLDOWN_MS) } },
      select: { id: true },
    });
    if (recent || !this.canReply(message.from)) return;

    const { url, ttlMinutes } = await this.auth.createPasswordResetLink(user.id);
    await this.prisma.user.update({ where: { id: user.id }, data: { phoneVerifiedDigits: message.from } });
    await this.reply(
      config,
      message.from,
      `Bonjour ${user.firstName}, voici votre lien pour choisir un nouveau mot de passe (valable ${ttlMinutes} minutes) :\n${url}\n\nSi vous n'avez rien demandé, ignorez ce message.`,
    );
  }

  private async replyDues(config: WhatsappConfig, from: string, user: User): Promise<void> {
    if (user.status !== UserStatus.ACTIVE || !user.associationId) {
      await this.reply(config, from, "Votre compte n'est pas encore actif. Contactez un administrateur de votre association.");
      return;
    }
    const quota = [ContributionPurpose.REGULAR_QUOTA, ContributionPurpose.LATE_QUOTA];
    const [association, contributions, pending, membership, pricing, setting] = await Promise.all([
      this.prisma.association.findUnique({ where: { id: user.associationId }, select: { name: true, domainName: true } }),
      this.prisma.contribution.findMany({
        where: { memberUserId: user.id, status: ContributionStatus.VALIDATED, purpose: { in: quota } },
        select: { monthReference: true, yearReference: true, coversPriorMonths: true, validatedAt: true, createdAt: true, amount: true },
      }),
      this.prisma.contribution.count({ where: { memberUserId: user.id, status: ContributionStatus.PENDING_VALIDATION, purpose: { in: quota } } }),
      this.prisma.membership.findFirst({
        where: { userId: user.id, leftAt: null, status: { notIn: ['REJECTED', 'SUSPENDED'] } },
        orderBy: { isPrimary: 'desc' },
        select: { antenna: { select: { defaultCurrency: true } } },
      }),
      this.prisma.pricing.findMany({ where: { associationId: user.associationId } }),
      this.prisma.associationSetting.findUnique({
        where: { associationId_key: { associationId: user.associationId, key: LATE_SETTING_KEY } },
        select: { value: true },
      }),
    ]);

    // Même tarif que les écrans « retardataires » : devise de l'antenne, sinon tarif EUR.
    const own = membership?.antenna?.defaultCurrency ?? 'EUR';
    const ownPrice = Number(pricing.find((p) => p.currency === own)?.monthlyQuota ?? 0);
    const monthlyPrice = ownPrice || Number(pricing.find((p) => p.currency === 'EUR')?.monthlyQuota ?? 0);
    const covered = buildCoveredMonths(contributions, monthlyPrice, user.createdAt);
    const payment = resolveLateSettings(setting?.value);
    const domain = (association?.domainName ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const base = domain ? `https://${domain}` : (process.env.FRONTEND_URL ?? '').split(',')[0].trim().replace(/\/+$/, '');

    await this.prisma.user.update({ where: { id: user.id }, data: { phoneVerifiedDigits: from } });
    await this.reply(
      config,
      from,
      duesMessage({
        firstName: user.firstName,
        associationName: association?.name ?? '',
        late: lateMonthList(covered, user.createdAt),
        paidUntil: paidUntil(covered),
        monthlyPrice,
        currency: ownPrice ? own : 'EUR',
        pending,
        paymentMethod: payment.paymentMethod,
        paymentPhone: payment.paymentPhone,
        url: base ? `${base}/member/contributions/history` : '',
      }),
    );
  }

  private async exactOwners(users: User[], from: string): Promise<User[]> {
    const owners: User[] = [];
    for (const user of users) {
      let dial: string | undefined;
      if (user.country && user.associationId) {
        const row = await this.prisma.associationSetting.findUnique({
          where: { associationId_key: { associationId: user.associationId, key: settingKey('country') } },
          select: { value: true },
        });
        dial = resolveList('country', row?.value).items.find((i) => i.value === user.country)?.dial;
      }
      if (ownsNumber(user.phone, from, dial)) owners.push(user);
    }
    return owners;
  }

  private canReply(to: string): boolean {
    const hourAgo = Date.now() - 3_600_000;
    return (this.replies.get(to) ?? []).filter((t) => t > hourAgo).length < REPLIES_PER_HOUR;
  }

  private async reply(config: WhatsappConfig, to: string, text: string): Promise<void> {
    if (!this.canReply(to)) return;
    if (this.replies.size >= MEMORY_MAX) this.replies.clear();
    this.replies.set(to, [...(this.replies.get(to) ?? []).filter((t) => t > Date.now() - 3_600_000), Date.now()]);
    const response = await fetch(`${config.apiUrl}/${config.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { preview_url: false, body: text } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Meta a refusé la réponse : ${response.status} ${(await response.text()).slice(0, 300)}`);
  }
}
