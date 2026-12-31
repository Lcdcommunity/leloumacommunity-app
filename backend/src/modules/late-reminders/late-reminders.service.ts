// backend/src/modules/late-reminders/late-reminders.service.ts
// v+ — 🆕 Rattrapage facultatif des mois d'avant l'inscription (`coversPriorMonths`, cf. contribution-lateness.util.ts).
// 🔥 MODIFIÉ (12/2026) : connexion par téléphone : l'e-mail d'un compte est devenu facultatif.
//
// v1.2 — 🔥 CORRIGÉ (retard de cotisation) : le retard part du MOIS DE CRÉATION du compte (avant : `approvedAt || createdAt`,
//   donc un membre pouvait être relancé alors que son écran le disait à jour) ; calcul unique de
//   common/utils/contribution-lateness.util.ts.
//
// v1.1 — 🧪 AJOUT : `sendTest()` — envoie la relance (même texte, même lien de clic) sur les appareils du SUPER ADMIN
//   lui-même, sans créer de notification ni compter comme relance : vérifie la chaîne push de bout en bout.
//
// v1.0 — 🆕 NOUVEAU : relances des membres en retard de cotisation (notification push en arrière-plan,
//   notification dans l'application, bandeau en tête de l'accueil membre). Module ISOLÉ, sans migration.
//
//   QUI : membres ACTIFS en retard d'au moins `minLateMonths` mois (même calcul que les élections / votes de
//         projet : buildCoveredMonths + computeLateMonths) — jamais les administrateurs.
//   QUAND : automatique, chaque semaine par membre (cron quotidien 09:00 UTC + GET /jobs/run-late-reminders) tant
//         qu'il n'a pas régularisé ; idempotent : la preuve d'envoi est la Notification (payload.kind = LATE_PAYMENT),
//         donc un membre n'est relancé qu'une fois par `intervalDays`, même si cron interne ET externe tournent.
//         Manuel : le super admin choisit les destinataires (antennes, nom, prénom, e-mail, téléphone) et envoie.
//   CLIC : le push ouvre le site (domaine) de l'association, espace membre → connexion demandée → bandeau en tête.
//   RÉGLAGES (par association — AssociationSetting `members.lateReminders`) : voir late-reminders-policy.ts.
//         Désactivé par défaut. Coupe-circuit global : LATE_REMINDERS_ENABLED=false ; cron interne : SCHEDULER_ENABLED.
//
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
  ContributionPurpose,
  ContributionStatus,
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationType,
  Prisma,
  ReminderKind,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PushService } from '../notifications/push.service';
import { ElectionEligibilityService } from '../elections/election-eligibility.service';
import { lateMonthsOf } from '../../common/utils/contribution-lateness.util';
import {
  LATE_KIND,
  LATE_SETTING_KEY,
  buildClickUrl,
  buildLateMessage,
  cleanPhone,
  matchesQuery,
  reminderWindowStart,
  resolveLateSettings,
  type LateReminderSettings,
} from './late-reminders-policy';

const QUOTA_PURPOSES = [ContributionPurpose.REGULAR_QUOTA, ContributionPurpose.LATE_QUOTA];
const MAX_LIST = 1000;
const MAX_SEND = 2000;
const CHUNK = 8;
const BANNER_CACHE_MS = 60_000;

export interface LateMember {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  antennaId: string | null;
  antennaName: string | null;
  lateMonths: number;
  deviceCount: number;
}

export interface CandidateFilters {
  antennaIds?: unknown;
  q?: unknown;
  userIds?: unknown;
  onlyNotReminded?: unknown;
}

export interface RunResult {
  associations: number;
  targeted: number;
  notified: number;
  pushDelivered: number;
  noDevice: number;
  pushFailed: number;
  skippedRecent: number;
  skipped?: boolean;
  reason?: string;
}

function strArray(v: unknown, max = 200): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64))].slice(0, max);
}

@Injectable()
export class LateRemindersService {
  private readonly logger = new Logger(LateRemindersService.name);
  private readonly running = new Set<string>();
  private readonly bannerCache = new Map<string, { at: number; value: unknown }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
    private readonly eligibility: ElectionEligibilityService,
  ) {}

  /* ───────────────────────── Réglages ───────────────────────── */

  private async loadSettings(associationId: string): Promise<LateReminderSettings> {
    const row = await this.prisma.associationSetting.findUnique({
      where: { associationId_key: { associationId, key: LATE_SETTING_KEY } },
      select: { value: true },
    });
    return resolveLateSettings(row?.value);
  }

  private async association(associationId: string) {
    const a = await this.prisma.association.findUnique({
      where: { id: associationId },
      select: { id: true, name: true, domainName: true },
    });
    if (!a) throw new BadRequestException('Association introuvable.');
    return a;
  }

  async getAdminView(user: AuthUser) {
    const [settings, assoc, antennas] = await Promise.all([
      this.loadSettings(user.associationId),
      this.association(user.associationId),
      this.prisma.antenna.findMany({
        where: { associationId: user.associationId },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
    ]);
    return {
      settings,
      association: { name: assoc.name, domainName: assoc.domainName },
      clickUrl: buildClickUrl(assoc.domainName, process.env.FRONTEND_URL),
      preview: buildLateMessage(settings, { associationName: assoc.name }),
      antennas,
      pushConfigured: this.push.getPublicKey() !== null,
    };
  }

  async saveSettings(user: AuthUser, body: Record<string, unknown>) {
    if (body.paymentPhone !== undefined && cleanPhone(body.paymentPhone) === null) {
      throw new BadRequestException('Numéro de paiement invalide (ex. +224628400056).');
    }
    const current = await this.loadSettings(user.associationId);
    const next = resolveLateSettings({ ...current, ...body });
    await this.prisma.associationSetting.upsert({
      where: { associationId_key: { associationId: user.associationId, key: LATE_SETTING_KEY } },
      create: {
        associationId: user.associationId,
        key: LATE_SETTING_KEY,
        value: next as unknown as Prisma.InputJsonValue,
        description: 'Relances des membres en retard de cotisation (push + bandeau)',
        updatedByUserId: user.id,
      },
      update: { value: next as unknown as Prisma.InputJsonValue, updatedByUserId: user.id },
    });
    this.bannerCache.clear();
    return this.getAdminView(user);
  }

  /* ───────────────────────── Calcul des membres en retard ───────────────────────── */

  private async lateMembers(associationId: string, minLateMonths: number, antennaIds: string[]): Promise<LateMember[]> {
    const okMembership = { status: { notIn: ['REJECTED', 'SUSPENDED'] as Array<'REJECTED' | 'SUSPENDED'> }, leftAt: null };
    const [users, pricingRows] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          associationId,
          role: UserRole.MEMBER,
          status: UserStatus.ACTIVE,
          deletedAt: null,
          ...(antennaIds.length ? { memberships: { some: { antennaId: { in: antennaIds }, ...okMembership } } } : {}),
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          createdAt: true,
          contributions: {
            where: { status: ContributionStatus.VALIDATED, purpose: { in: QUOTA_PURPOSES } },
            select: { monthReference: true, yearReference: true, coversPriorMonths: true, validatedAt: true, createdAt: true, amount: true },
          },
          memberships: {
            where: { ...okMembership, ...(antennaIds.length ? { antennaId: { in: antennaIds } } : {}) },
            orderBy: { isPrimary: 'desc' },
            take: 1,
            select: { antenna: { select: { id: true, name: true, defaultCurrency: true } } },
          },
          _count: { select: { pushSubscriptions: true } },
        },
      }),
      this.prisma.pricing.findMany({ where: { associationId } }),
    ]);
    const pricing: Record<string, number> = {};
    for (const p of pricingRows) pricing[p.currency] = Number(p.monthlyQuota);

    const out: LateMember[] = [];
    for (const u of users) {
      const antenna = u.memberships[0]?.antenna;
      const price = pricing[antenna?.defaultCurrency ?? 'EUR'] || pricing['EUR'] || 0;
      const late = lateMonthsOf(u.contributions, price, u.createdAt);
      if (late < minLateMonths) continue;
      out.push({
        id: u.id,
        firstName: u.firstName,
        lastName: u.lastName,
        email: u.email,
        phone: u.phone,
        antennaId: antenna?.id ?? null,
        antennaName: antenna?.name ?? null,
        lateMonths: late,
        deviceCount: u._count.pushSubscriptions,
      });
    }
    return out.sort((a, b) => b.lateMonths - a.lateMonths || a.lastName.localeCompare(b.lastName));
  }

  /** Dernière relance (LATE_PAYMENT) de chaque membre, sur les 180 derniers jours. */
  private async lastReminders(associationId: string, userIds: string[]): Promise<Map<string, Date>> {
    const map = new Map<string, Date>();
    if (userIds.length === 0) return map;
    const since = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);
    for (let i = 0; i < userIds.length; i += 500) {
      const ids = userIds.slice(i, i + 500);
      const rows = await this.prisma.notification.findMany({
        where: {
          associationId,
          type: NotificationType.REMINDER_CONTRIBUTION_DELAY,
          payload: { path: ['kind'], equals: LATE_KIND },
          createdAt: { gte: since },
          userId: { in: ids },
        },
        orderBy: { createdAt: 'desc' },
        select: { userId: true, createdAt: true },
      });
      for (const r of rows) if (r.userId && !map.has(r.userId)) map.set(r.userId, r.createdAt);
    }
    return map;
  }

  private async validAntennaIds(associationId: string, raw: unknown): Promise<string[]> {
    const ids = strArray(raw, 100);
    if (ids.length === 0) return [];
    const rows = await this.prisma.antenna.findMany({ where: { id: { in: ids }, associationId }, select: { id: true } });
    return rows.map((r) => r.id);
  }

  /** Test : la relance telle que la recevra un membre, envoyée aux appareils de l'appelant (aucune trace, aucun compteur). */
  async sendTest(user: AuthUser) {
    const [settings, assoc, devices] = await Promise.all([
      this.loadSettings(user.associationId),
      this.association(user.associationId),
      this.prisma.pushSubscription.count({ where: { userId: user.id } }),
    ]);
    if (devices === 0) return { devices: 0, delivered: 0, failed: 0 };
    const me = await this.prisma.user.findUnique({ where: { id: user.id }, select: { firstName: true } });
    const msg = buildLateMessage(settings, { associationName: assoc.name, firstName: me?.firstName });
    const res = await this.push.sendToUser(user.id, assoc.id, {
      title: msg.title,
      body: msg.body,
      tag: 'late-payment-test',
      requireInteraction: true,
      data: { url: buildClickUrl(assoc.domainName, process.env.FRONTEND_URL), type: 'REMINDER_CONTRIBUTION_DELAY' },
    });
    return { devices, delivered: res.sent, failed: res.failed };
  }

  /* ───────────────────────── Super admin : liste + envoi manuel ───────────────────────── */

  async listCandidates(user: AuthUser, f: CandidateFilters) {
    const settings = await this.loadSettings(user.associationId);
    const antennaIds = await this.validAntennaIds(user.associationId, f.antennaIds);
    if (strArray(f.antennaIds, 100).length > 0 && antennaIds.length === 0) {
      return { total: 0, matching: 0, items: [], truncated: false, stats: { withDevice: 0, recentlyReminded: 0 }, minLateMonths: settings.minLateMonths };
    }
    const all = await this.lateMembers(user.associationId, settings.minLateMonths, antennaIds);
    const filtered = all.filter((m) => matchesQuery(m, typeof f.q === 'string' ? f.q : ''));
    const last = await this.lastReminders(user.associationId, filtered.map((m) => m.id));
    const windowStart = reminderWindowStart(settings.intervalDays);
    const items = filtered.slice(0, MAX_LIST).map((m) => {
      const at = last.get(m.id) ?? null;
      return { ...m, lastReminderAt: at ? at.toISOString() : null, recentlyReminded: !!at && at >= windowStart };
    });
    return {
      total: all.length,
      matching: filtered.length,
      items,
      truncated: filtered.length > MAX_LIST,
      stats: {
        withDevice: filtered.filter((m) => m.deviceCount > 0).length,
        recentlyReminded: items.filter((i) => i.recentlyReminded).length,
      },
      minLateMonths: settings.minLateMonths,
    };
  }

  async sendManual(user: AuthUser, body: CandidateFilters & { title?: unknown; message?: unknown }) {
    const settings = await this.loadSettings(user.associationId);
    const assoc = await this.association(user.associationId);
    const antennaIds = await this.validAntennaIds(user.associationId, body.antennaIds);
    if (strArray(body.antennaIds, 100).length > 0 && antennaIds.length === 0) {
      throw new BadRequestException('Antenne inconnue pour cette association.');
    }
    const picked = new Set(strArray(body.userIds, MAX_SEND));
    let members = (await this.lateMembers(user.associationId, settings.minLateMonths, antennaIds)).filter((m) =>
      matchesQuery(m, typeof body.q === 'string' ? body.q : ''),
    );
    if (picked.size > 0) members = members.filter((m) => picked.has(m.id));
    if (members.length === 0) throw new BadRequestException('Aucun membre en retard ne correspond à ces filtres.');
    if (members.length > MAX_SEND) throw new BadRequestException(`Trop de destinataires (${members.length}) : affinez les filtres (max ${MAX_SEND}).`);

    let skippedRecent = 0;
    if (body.onlyNotReminded !== false) {
      const last = await this.lastReminders(user.associationId, members.map((m) => m.id));
      const start = reminderWindowStart(settings.intervalDays);
      const before = members.length;
      members = members.filter((m) => {
        const at = last.get(m.id);
        return !at || at < start;
      });
      skippedRecent = before - members.length;
    }

    const override = {
      title: typeof body.title === 'string' ? body.title.slice(0, 120) : null,
      message: typeof body.message === 'string' ? body.message.slice(0, 400) : null,
    };
    const res = await this.deliver(assoc, settings, members, { manual: true, userId: user.id, override });
    await this.log(assoc.id, res, true, user.id, { antennaIds, q: body.q ?? null, selected: picked.size, skippedRecent });
    return { ...res, skippedRecent };
  }

  /* ───────────────────────── Envoi (commun manuel / automatique) ───────────────────────── */

  private async deliver(
    assoc: { id: string; name: string; domainName: string | null },
    settings: LateReminderSettings,
    members: LateMember[],
    opts: { manual: boolean; userId?: string; override?: { title?: string | null; message?: string | null } },
  ) {
    const url = buildClickUrl(assoc.domainName, process.env.FRONTEND_URL);
    const r = { targeted: members.length, notified: 0, pushDelivered: 0, noDevice: 0, pushFailed: 0 };

    const one = async (m: LateMember) => {
      const msg = buildLateMessage(settings, { associationName: assoc.name, firstName: m.firstName }, opts.override);
      try {
        const n = await this.prisma.notification.create({
          data: {
            associationId: assoc.id,
            antennaId: m.antennaId,
            userId: m.id,
            type: NotificationType.REMINDER_CONTRIBUTION_DELAY,
            title: msg.title,
            message: msg.body,
            payload: { kind: LATE_KIND, lateMonths: m.lateMonths, manual: opts.manual } as Prisma.InputJsonValue,
            createdByUserId: opts.userId ?? null,
            recipients: { create: { userId: m.id, channel: NotificationChannel.IN_APP } },
          },
          select: { id: true },
        });
        r.notified++;

        if (!settings.push) return;
        if (m.deviceCount === 0) {
          r.noDevice++;
          return;
        }
        const res = await this.push.sendToUser(m.id, assoc.id, {
          title: msg.title,
          body: msg.body,
          tag: 'late-payment',
          requireInteraction: true,
          data: { url, type: 'REMINDER_CONTRIBUTION_DELAY', notificationId: n.id },
        });
        const ok = res.sent > 0;
        if (ok) r.pushDelivered++;
        else r.pushFailed++;
        await this.prisma.notificationRecipient
          .create({
            data: {
              notificationId: n.id,
              userId: m.id,
              channel: NotificationChannel.PUSH,
              deliveryStatus: ok ? NotificationDeliveryStatus.SENT : NotificationDeliveryStatus.FAILED,
              sentAt: ok ? new Date() : null,
              failedAt: ok ? null : new Date(),
            },
          })
          .catch(() => undefined);
      } catch (e) {
        r.pushFailed++;
        this.logger.error(`Relance impossible pour ${m.id} : ${(e as Error).message}`);
      }
    };

    for (let i = 0; i < members.length; i += CHUNK) {
      await Promise.all(members.slice(i, i + CHUNK).map(one));
    }
    return r;
  }

  private async log(
    associationId: string,
    r: { targeted: number; notified: number; pushDelivered: number; pushFailed: number },
    manual: boolean,
    userId: string | null,
    details: Record<string, unknown>,
  ) {
    await this.prisma.reminderRunLog
      .create({
        data: {
          associationId,
          kind: ReminderKind.CONTRIBUTION_DELAY_CUSTOM,
          channel: NotificationChannel.PUSH,
          recipientsCount: r.targeted,
          successCount: r.pushDelivered,
          failedCount: r.pushFailed,
          triggeredByUserId: userId,
          details: { source: 'late-reminders', manual, notified: r.notified, ...details } as Prisma.InputJsonValue,
        },
      })
      .catch((e: Error) => this.logger.warn(`Journal de relance non écrit : ${e.message}`));
  }

  /* ───────────────────────── Automatique (hebdomadaire) ───────────────────────── */

  private globallyEnabled(): boolean {
    return String(process.env.LATE_REMINDERS_ENABLED ?? 'true').toLowerCase() !== 'false';
  }

  /** Cron interne : tous les jours à 09:00 UTC ; chaque membre n'est relancé qu'une fois par `intervalDays`. */
  @Cron('0 9 * * *')
  async cron() {
    if ((process.env.SCHEDULER_ENABLED || 'true') !== 'true') return;
    try {
      this.logger.log(`[CRON] Relances de retard : ${JSON.stringify(await this.runAuto())}`);
    } catch (e) {
      this.logger.error(`[CRON] Relances de retard en échec : ${(e as Error).message}`);
    }
  }

  async runAuto(): Promise<RunResult> {
    const total: RunResult = { associations: 0, targeted: 0, notified: 0, pushDelivered: 0, noDevice: 0, pushFailed: 0, skippedRecent: 0 };
    if (!this.globallyEnabled()) return { ...total, skipped: true, reason: 'LATE_REMINDERS_ENABLED=false' };

    const associations = await this.prisma.association.findMany({
      where: { isActive: true },
      select: { id: true, name: true, domainName: true },
    });
    for (const assoc of associations) {
      if (this.running.has(assoc.id)) continue;
      this.running.add(assoc.id);
      try {
        const settings = await this.loadSettings(assoc.id);
        if (!settings.enabled) continue;
        total.associations++;
        const late = await this.lateMembers(assoc.id, settings.minLateMonths, []);
        const last = await this.lastReminders(assoc.id, late.map((m) => m.id));
        const start = reminderWindowStart(settings.intervalDays);
        const due = late.filter((m) => {
          const at = last.get(m.id);
          return !at || at < start;
        });
        total.skippedRecent += late.length - due.length;
        if (due.length === 0) continue;
        const res = await this.deliver(assoc, settings, due, { manual: false });
        await this.log(assoc.id, res, false, null, { skippedRecent: late.length - due.length });
        total.targeted += res.targeted;
        total.notified += res.notified;
        total.pushDelivered += res.pushDelivered;
        total.noDevice += res.noDevice;
        total.pushFailed += res.pushFailed;
      } catch (e) {
        this.logger.error(`[${assoc.name}] Relances de retard en échec : ${(e as Error).message}`);
      } finally {
        this.running.delete(assoc.id);
      }
    }
    return total;
  }

  /* ───────────────────────── Membre : bandeau d'accueil ───────────────────────── */

  async getMyBanner(user: AuthUser) {
    const none = { show: false as const };
    if (user.role !== UserRole.MEMBER) return none;
    const hit = this.bannerCache.get(user.id);
    if (hit && Date.now() - hit.at < BANNER_CACHE_MS) return hit.value;

    const settings = await this.loadSettings(user.associationId);
    let value: unknown = none;
    if (settings.enabled && settings.banner) {
      const late = await this.eligibility.lateMonthsForUser(user.associationId, user.id);
      if (late >= settings.minLateMonths) {
        const [assoc, me] = await Promise.all([
          this.association(user.associationId),
          this.prisma.user.findUnique({ where: { id: user.id }, select: { firstName: true } }),
        ]);
        const msg = buildLateMessage(settings, { associationName: assoc.name, firstName: me?.firstName });
        value = {
          show: true as const,
          title: msg.title,
          body: msg.body,
          paymentMethod: settings.paymentMethod,
          paymentPhone: settings.paymentPhone || null,
          lateMonths: late,
        };
      }
    }
    if (this.bannerCache.size > 2000) this.bannerCache.clear();
    this.bannerCache.set(user.id, { at: Date.now(), value });
    return value;
  }
}
