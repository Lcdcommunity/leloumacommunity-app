// backend/src/modules/profile-completion/profile-completion.service.ts
// 🔥 MODIFIÉ (12/2026) : connexion par téléphone : l'e-mail d'un compte est devenu facultatif.
//
// v1.1 — 🆕 AJOUT (page super admin) : statistiques PAR ANTENNE dans getAdminView (membres actifs / profils incomplets) et
//   `sendTest()` : envoie l'e-mail de rappel à l'adresse du super admin lui-même (vérifie le SMTP, aucune trace, aucun compteur).
//
// v1.0 — 🆕 NOUVEAU : invitation à compléter son profil (alerte du tableau de bord) + rappel e-mail tous les 3 jours.
//   Module ISOLÉ, sans migration (réglages = AssociationSetting, preuve d'envoi = Notification).
//
//   ALERTE : GET /profile-completion/me → { show, percent, missing[] } ; la bannière du tableau de bord membre s'affiche
//            à CHAQUE connexion / ouverture de l'accueil tant qu'il manque un champ indispensable (aucun « ne plus
//            afficher »), et un clic mène à /member/profile?completer=1. Pas de cache : après l'enregistrement du
//            profil, la bannière disparaît immédiatement (une seule lecture par id, très légère).
//   E-MAIL : cron quotidien 10:00 UTC + GET /jobs/run-profile-reminders. Un membre n'est relancé qu'une fois par
//            `intervalDays` (3) ; la preuve d'envoi est la Notification (type SYSTEM_ALERT, payload.kind =
//            PROFILE_INCOMPLETE), écrite SEULEMENT après acceptation par le serveur SMTP (un échec est retenté au
//            passage suivant). Le premier rappel n'est dû qu'après `startAfterDays` jours d'existence du compte.
//            Idempotent : cron interne ET externe peuvent coexister. `maxPerRun` étale l'envoi sur plusieurs jours
//            quand beaucoup de membres existants ont un profil incomplet (premier passage après déploiement).
//   RÉGLAGES (AssociationSetting `members.profileCompletion`) : voir profile-completion-policy.ts.
//   COUPE-CIRCUITS : PROFILE_REMINDERS_ENABLED=false (e-mails) ; SCHEDULER_ENABLED (cron interne) ; JOBS_ENABLED (route).
//
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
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
import { ProfileRemindersMailerService } from './profile-reminders-mailer.service';
import {
  FIELD_CATALOG,
  PROFILE_KIND,
  PROFILE_SETTING_KEY,
  buildProfileUrl,
  buildReminderText,
  evaluateProfile,
  isOldEnough,
  requiredFieldDefs,
  reminderWindowStart,
  resolveProfileSettings,
  type MissingField,
  type ProfileCompletionSettings,
} from './profile-completion-policy';

const PAGE = 500;
const CHUNK = 5;

const PROFILE_SELECT = {
  profilePhotoFileId: true,
  birthDate: true,
  originSubPrefecture: true,
  originVillage: true,
  city: true,
  country: true,
  addressLine1: true,
  phone: true,
  placeOfBirth: true,
  countryOfBirth: true,
  function: true,
  professionalStatus: true,
} satisfies Prisma.UserSelect;

export interface ProfileRunResult {
  associations: number;
  incomplete: number;
  due: number;
  sent: number;
  failed: number;
  deferred: number;
  skippedRecent: number;
  skipped?: boolean;
  reason?: string;
}

@Injectable()
export class ProfileCompletionService {
  private readonly logger = new Logger(ProfileCompletionService.name);
  private readonly running = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: ProfileRemindersMailerService,
  ) {}

  /* ───────────────────────── Réglages ───────────────────────── */

  private async loadSettings(associationId: string): Promise<ProfileCompletionSettings> {
    const row = await this.prisma.associationSetting.findUnique({
      where: { associationId_key: { associationId, key: PROFILE_SETTING_KEY } },
      select: { value: true },
    });
    return resolveProfileSettings(row?.value);
  }

  /* ───────────────────────── Membre : alerte du tableau de bord ───────────────────────── */

  async getMyCompletion(user: AuthUser) {
    const hidden = { show: false as const, complete: true, percent: 100, total: 0, filled: 0, missing: [] as MissingField[], required: [] as MissingField[] };
    if (user.role !== UserRole.MEMBER) return hidden;

    const [settings, me] = await Promise.all([
      this.loadSettings(user.associationId),
      this.prisma.user.findFirst({
        where: { id: user.id, associationId: user.associationId, deletedAt: null },
        select: PROFILE_SELECT,
      }),
    ]);
    if (!me) return hidden;

    const ev = evaluateProfile(me, settings);
    return {
      show: settings.enabled && settings.banner && !ev.complete,
      complete: ev.complete,
      percent: ev.percent,
      total: ev.total,
      filled: ev.filled,
      missing: ev.missing,
      required: settings.enabled ? requiredFieldDefs(settings) : [],
    };
  }

  /* ───────────────────────── Super admin : réglages + statistiques ───────────────────────── */

  async getAdminView(user: AuthUser) {
    const settings = await this.loadSettings(user.associationId);
    const incomplete = await this.scanIncomplete(user.associationId, settings);
    const byField: Record<string, number> = {};
    for (const m of incomplete.members) for (const f of m.missing) byField[f.code] = (byField[f.code] ?? 0) + 1;
    const antennas = await this.prisma.antenna.findMany({
      where: { associationId: user.associationId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    });
    const byAntenna = antennas
      .map((a) => ({ id: a.id, name: a.name, members: incomplete.perAntenna.get(a.id)?.members ?? 0, incomplete: incomplete.perAntenna.get(a.id)?.incomplete ?? 0 }))
      .filter((a) => a.members > 0);
    const orphan = incomplete.perAntenna.get('');
    if (orphan && orphan.members > 0) byAntenna.push({ id: '', name: 'Sans antenne', members: orphan.members, incomplete: orphan.incomplete });
    return {
      settings,
      catalog: FIELD_CATALOG.map((f) => ({ code: f.code, label: f.label, section: f.section })),
      stats: { members: incomplete.total, incomplete: incomplete.members.length, byField, byAntenna },
      smtpConfigured: this.mailer.isConfigured(),
    };
  }

  async saveSettings(user: AuthUser, body: Record<string, unknown>) {
    const current = await this.loadSettings(user.associationId);
    const next = resolveProfileSettings({ ...current, ...body });
    await this.prisma.associationSetting.upsert({
      where: { associationId_key: { associationId: user.associationId, key: PROFILE_SETTING_KEY } },
      create: {
        associationId: user.associationId,
        key: PROFILE_SETTING_KEY,
        value: next as unknown as Prisma.InputJsonValue,
        description: 'Invitation à compléter le profil (alerte + rappel e-mail)',
        updatedByUserId: user.id,
      },
      update: { value: next as unknown as Prisma.InputJsonValue, updatedByUserId: user.id },
    });
    return this.getAdminView(user);
  }

  /** Test : envoie le rappel (tous les champs indispensables listés) à l'adresse du super admin, sans trace ni compteur. */
  async sendTest(user: AuthUser) {
    if (!this.mailer.isConfigured()) return { sent: false, reason: 'SMTP non configuré (SMTP_HOST manquant).' };
    const [settings, assoc, me] = await Promise.all([
      this.loadSettings(user.associationId),
      this.association(user.associationId),
      this.prisma.user.findUnique({ where: { id: user.id }, select: { firstName: true, email: true } }),
    ]);
    if (!me?.email) return { sent: false, reason: 'Aucune adresse e-mail sur votre compte.' };
    const sent = await this.mailer.sendReminder({
      to: me.email,
      firstName: me.firstName,
      association: assoc.branding,
      missing: requiredFieldDefs(settings),
      intervalDays: settings.intervalDays,
      url: buildProfileUrl(assoc.domainName, process.env.FRONTEND_URL),
    });
    return { sent, to: me.email, reason: sent ? null : "Le serveur SMTP a refusé l'envoi (voir les journaux de l'API)." };
  }

  /** Aperçu de l'e-mail de rappel (tel que le recevra un membre), sans envoi. */
  async previewEmail(user: AuthUser) {
    const [settings, assoc, me] = await Promise.all([
      this.loadSettings(user.associationId),
      this.association(user.associationId),
      this.prisma.user.findUnique({ where: { id: user.id }, select: { firstName: true } }),
    ]);
    const missing = requiredFieldDefs(settings);
    return this.mailer.buildHtml({
      firstName: me?.firstName,
      association: assoc.branding,
      missing,
      intervalDays: settings.intervalDays,
      url: buildProfileUrl(assoc.domainName, process.env.FRONTEND_URL),
    });
  }

  /* ───────────────────────── Calcul des profils incomplets ───────────────────────── */

  private async association(associationId: string) {
    const a = await this.prisma.association.findUnique({
      where: { id: associationId },
      select: {
        id: true,
        name: true,
        domainName: true,
        phone: true,
        email: true,
        websiteUrl: true,
        logoFile: { select: { url: true } },
      },
    });
    if (!a) throw new BadRequestException('Association introuvable.');
    return {
      id: a.id,
      name: a.name,
      domainName: a.domainName,
      branding: { name: a.name, logoUrl: a.logoFile?.url ?? null, phone: a.phone, email: a.email, websiteUrl: a.websiteUrl },
    };
  }

  /** Parcourt les membres ACTIFS par pages (montée en charge) et retient ceux dont le profil est incomplet. */
  private async scanIncomplete(associationId: string, settings: ProfileCompletionSettings) {
    const members: Array<{ id: string; email: string | null; firstName: string; antennaId: string | null; createdAt: Date; missing: MissingField[] }> = [];
    let total = 0;
    const perAntenna = new Map<string, { members: number; incomplete: number }>();
    let cursor: string | undefined;
    for (;;) {
      const rows = await this.prisma.user.findMany({
        where: { associationId, role: UserRole.MEMBER, status: UserStatus.ACTIVE, deletedAt: null },
        orderBy: { id: 'asc' },
        take: PAGE,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        select: {
          id: true,
          createdAt: true,
          ...PROFILE_SELECT,
          email: true,
          firstName: true,
          memberships: {
            where: { status: { notIn: ['REJECTED', 'SUSPENDED'] as Array<'REJECTED' | 'SUSPENDED'> }, leftAt: null },
            orderBy: { isPrimary: 'desc' },
            take: 1,
            select: { antennaId: true },
          },
        },
      });
      if (rows.length === 0) break;
      for (const r of rows) {
        total++;
        const ev = evaluateProfile(r, settings);
        const key = r.memberships[0]?.antennaId ?? '';
        const slot = perAntenna.get(key) ?? { members: 0, incomplete: 0 };
        slot.members++;
        if (!ev.complete) slot.incomplete++;
        perAntenna.set(key, slot);
        if (ev.complete) continue;
        members.push({
          id: r.id,
          email: r.email,
          firstName: r.firstName,
          antennaId: r.memberships[0]?.antennaId ?? null,
          createdAt: r.createdAt,
          missing: ev.missing,
        });
      }
      cursor = rows[rows.length - 1].id;
      if (rows.length < PAGE) break;
    }
    return { total, members, perAntenna };
  }

  /** Dernier rappel de profil de chaque membre (sur 90 jours). */
  private async lastReminders(associationId: string, userIds: string[]): Promise<Map<string, Date>> {
    const map = new Map<string, Date>();
    const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    for (let i = 0; i < userIds.length; i += 500) {
      const rows = await this.prisma.notification.findMany({
        where: {
          associationId,
          type: NotificationType.SYSTEM_ALERT,
          payload: { path: ['kind'], equals: PROFILE_KIND },
          createdAt: { gte: since },
          userId: { in: userIds.slice(i, i + 500) },
        },
        orderBy: { createdAt: 'desc' },
        select: { userId: true, createdAt: true },
      });
      for (const r of rows) if (r.userId && !map.has(r.userId)) map.set(r.userId, r.createdAt);
    }
    return map;
  }

  /* ───────────────────────── Envoi des rappels e-mail ───────────────────────── */

  private globallyEnabled(): boolean {
    return String(process.env.PROFILE_REMINDERS_ENABLED ?? 'true').toLowerCase() !== 'false';
  }

  /** Cron interne : tous les jours à 10:00 UTC ; chaque membre n'est relancé qu'une fois par `intervalDays`. */
  @Cron('0 10 * * *')
  async cron() {
    if ((process.env.SCHEDULER_ENABLED || 'true') !== 'true') return;
    try {
      this.logger.log(`[CRON] Rappels de profil : ${JSON.stringify(await this.runAuto())}`);
    } catch (e) {
      this.logger.error(`[CRON] Rappels de profil en échec : ${(e as Error).message}`);
    }
  }

  async runAuto(): Promise<ProfileRunResult> {
    const total: ProfileRunResult = { associations: 0, incomplete: 0, due: 0, sent: 0, failed: 0, deferred: 0, skippedRecent: 0 };
    if (!this.globallyEnabled()) return { ...total, skipped: true, reason: 'PROFILE_REMINDERS_ENABLED=false' };
    if (!this.mailer.isConfigured()) return { ...total, skipped: true, reason: 'SMTP non configuré' };

    const associations = await this.prisma.association.findMany({ where: { isActive: true }, select: { id: true, name: true } });
    for (const a of associations) {
      if (this.running.has(a.id)) continue;
      this.running.add(a.id);
      try {
        const settings = await this.loadSettings(a.id);
        if (!settings.enabled || !settings.email) continue;
        total.associations++;

        const { members } = await this.scanIncomplete(a.id, settings);
        total.incomplete += members.length;
        if (members.length === 0) continue;

        const last = await this.lastReminders(a.id, members.map((m) => m.id));
        const windowStart = reminderWindowStart(settings.intervalDays);
        const now = new Date();
        const dueAll = members
          .filter((m) => m.email && isOldEnough(m.createdAt, settings.startAfterDays, now))
          .filter((m) => {
            const at = last.get(m.id);
            return !at || at < windowStart;
          })
          // Les plus anciens comptes d'abord : ce sont ceux qui attendent depuis le plus longtemps.
          .sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime());
        total.skippedRecent += members.length - dueAll.length;

        const due = dueAll.slice(0, settings.maxPerRun);
        total.deferred += dueAll.length - due.length;
        total.due += due.length;
        if (due.length === 0) continue;

        const assoc = await this.association(a.id);
        const url = buildProfileUrl(assoc.domainName, process.env.FRONTEND_URL);
        let sent = 0;
        let failed = 0;

        const one = async (m: (typeof due)[number]) => {
          const ok = await this.mailer.sendReminder({
            to: m.email!,
            firstName: m.firstName,
            association: assoc.branding,
            missing: m.missing,
            intervalDays: settings.intervalDays,
            url,
          });
          if (!ok) {
            failed++;
            return;
          }
          sent++;
          const t = buildReminderText({ associationName: assoc.name, firstName: m.firstName, intervalDays: settings.intervalDays }, m.missing);
          // Preuve d'envoi (idempotence) + trace dans le centre de notifications du membre.
          await this.prisma.notification
            .create({
              data: {
                associationId: a.id,
                antennaId: m.antennaId,
                userId: m.id,
                type: NotificationType.SYSTEM_ALERT,
                title: t.title,
                message: `Il manque ${m.missing.length} information${m.missing.length > 1 ? 's' : ''} sur votre profil : ${m.missing.map((x) => x.label).join(', ')}.`,
                payload: { kind: PROFILE_KIND, missing: m.missing.map((x) => x.code), url: '/member/profile?completer=1' } as Prisma.InputJsonValue,
                recipients: {
                  create: [
                    { userId: m.id, channel: NotificationChannel.IN_APP },
                    { userId: m.id, channel: NotificationChannel.EMAIL, deliveryStatus: NotificationDeliveryStatus.SENT, sentAt: new Date() },
                  ],
                },
              },
              select: { id: true },
            })
            .catch((e: Error) => this.logger.error(`Preuve d'envoi non écrite pour ${m.id} : ${e.message}`));
        };

        for (let i = 0; i < due.length; i += CHUNK) {
          await Promise.all(due.slice(i, i + CHUNK).map(one));
        }
        total.sent += sent;
        total.failed += failed;

        await this.prisma.reminderRunLog
          .create({
            data: {
              associationId: a.id,
              kind: ReminderKind.GENERAL_ANNOUNCEMENT,
              channel: NotificationChannel.EMAIL,
              recipientsCount: due.length,
              successCount: sent,
              failedCount: failed,
              triggeredByUserId: null,
              details: { source: 'profile-completion', incomplete: members.length, deferred: dueAll.length - due.length } as Prisma.InputJsonValue,
            },
          })
          .catch((e: Error) => this.logger.warn(`Journal de rappel non écrit : ${e.message}`));
      } catch (e) {
        this.logger.error(`[${a.name}] Rappels de profil en échec : ${(e as Error).message}`);
      } finally {
        this.running.delete(a.id);
      }
    }
    return total;
  }
}
