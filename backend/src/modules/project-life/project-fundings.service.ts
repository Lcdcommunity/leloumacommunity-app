// backend/src/modules/project-life/project-fundings.service.ts
//
// v1.1 — 🆕 AJOUT : COMPTABILISATION OPTIONNELLE dans la caisse. À l'encaissement (création « reçu » ou encaissement
//   d'une promesse), l'admin peut cocher « comptabiliser » : une `LedgerEntry` DONATION_IN (antenne du projet, devise
//   du projet, `projectId`) est créée DANS LA MÊME `$transaction` et liée par `ProjectFunding.ledgerEntryId`
//   (unique). Modifier le montant / la date met l'écriture à jour, supprimer le financement la retire (même règle que
//   les cotisations annulées), « décomptabiliser » la retire sans supprimer le financement. Droit requis :
//   bureau (SUPER_ADMIN / SYSTEM_ADMIN) ou ANTENNA_ADMIN avec `canValidateContributions` sur l'antenne du projet.
//   Réglage par association `projects.fundingLedger` = {"enabled":true,"defaultChecked":false,"excludedTypes":["ANTENNA"]}
//   (un fonds « ANTENNA » vient déjà de la caisse : jamais compté deux fois). Sans case cochée : comportement v1.0.
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : FINANCEURS et FONDS COLLECTÉS d'un projet. Table nouvelle
//   `project_fundings` (promesse PLEDGED → reçu RECEIVED). ⚠️ Suivi INFORMATIF : n'écrit RIEN dans le ledger
//   (les soldes d'antenne ne bougent pas) SAUF si l'admin coche « comptabiliser » (v1.1, voir ci-dessus).
//   • `Project.amountRaised` (fonds collectés, déjà affiché partout) est recalculé = somme des financements
//     REÇUS dans la devise du projet, dans la MÊME transaction et sous verrou de ligne (`FOR UPDATE`) ;
//   • au 1er financement, un éventuel montant « collecté » saisi à la main avant est conservé sous la forme d'une
//     ligne « Solde saisi avant le suivi des financeurs » (aucune perte silencieuse) ;
//   • la devise d'un financement est TOUJOURS celle du projet (jamais choisie dans le formulaire) ;
//   • encaisser une promesse = `updateMany` conditionné à PLEDGED (409 sinon) ;
//   • lecture : les membres ne voient QUE le résumé agrégé (pas les noms ni les montants individuels) ;
//     détail réservé aux administrateurs (droit `canManageProjects`). Le responsable-membre n'a pas accès.
//
import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { AuditAction, LedgerEntryType, Prisma, ProjectFundingStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { ProjectAccessService, type ProjectCore } from './project-access.service';
import {
  cleanText,
  computeFundingSummary,
  fundingLedgerBlockReason,
  optionalDate,
  parseFunderType,
  positiveAmount,
  resolveFundingLedgerSettings,
  type FundingLedgerSettings,
} from './project-life-policy';

const MAX_FUNDINGS = 500;

type Tx = Prisma.TransactionClient;

@Injectable()
export class ProjectFundingsService {
  private readonly logger = new Logger(ProjectFundingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  private async logAudit(user: AuthUser, entityId: string, details: Record<string, string | number | boolean | null>) {
    if (!this.audit) return;
    try {
      await this.audit.log({
        associationId: user.associationId,
        actorUserId: user.id,
        action: AuditAction.UPDATE_PROJECT,
        entity: 'ProjectFunding',
        entityId,
        details,
      });
    } catch (err) {
      this.logger.warn(`Audit financement non enregistré : ${(err as Error)?.message ?? err}`);
    }
  }

  private shape(f: {
    id: string;
    funderType: string;
    funderName: string;
    amount: Prisma.Decimal | number;
    currency: string;
    status: string;
    expectedAt: Date | null;
    receivedAt: Date | null;
    note: string | null;
    ledgerEntryId?: string | null;
    createdAt: Date;
  }) {
    return {
      id: f.id,
      funderType: f.funderType,
      funderName: f.funderName,
      amount: Number(f.amount),
      currency: f.currency,
      status: f.status,
      expectedAt: f.expectedAt ? f.expectedAt.toISOString() : null,
      receivedAt: f.receivedAt ? f.receivedAt.toISOString() : null,
      note: f.note,
      ledgerPosted: !!f.ledgerEntryId,
      createdAt: f.createdAt.toISOString(),
    };
  }

  private currencyOf(project: ProjectCore): string {
    return project.currency ?? 'EUR';
  }

  /** Recalcule Project.amountRaised (financements REÇUS, devise du projet) — à appeler DANS une transaction. */
  private async syncRaised(tx: Tx, project: Pick<ProjectCore, 'id' | 'currency'>) {
    const currency = project.currency ?? 'EUR';
    const [sum, total] = await Promise.all([
      tx.projectFunding.aggregate({
        where: { projectId: project.id, status: ProjectFundingStatus.RECEIVED, currency },
        _sum: { amount: true },
      }),
      tx.projectFunding.count({ where: { projectId: project.id } }),
    ]);
    await tx.project.update({
      where: { id: project.id },
      data: { amountRaised: total === 0 ? null : new Prisma.Decimal(sum._sum.amount ?? 0) },
    });
  }

  private async lockProject(tx: Tx, projectId: string) {
    await tx.$queryRaw`SELECT "id" FROM "projects" WHERE "id" = ${projectId} FOR UPDATE`;
  }

  // ─── Caisse (ledger) ───────────────────────────────────────────────────────

  private async ledgerSettings(associationId: string): Promise<FundingLedgerSettings> {
    const row = await this.prisma.associationSetting.findUnique({
      where: { associationId_key: { associationId, key: 'projects.fundingLedger' } },
      select: { value: true },
    });
    return resolveFundingLedgerSettings(row?.value);
  }

  /** Droit « trésorier » : bureau, ou admin d'antenne avec `canValidateContributions` sur l'antenne du projet. */
  private async hasLedgerRight(user: AuthUser, antennaId: string | null): Promise<boolean> {
    if (user.role === UserRole.SUPER_ADMIN || user.role === UserRole.SYSTEM_ADMIN) return true;
    if (user.role !== UserRole.ANTENNA_ADMIN || !antennaId) return false;
    const n = await this.prisma.antennaAdminAssignment.count({
      where: { adminUserId: user.id, antennaId, isActive: true, canValidateContributions: true },
    });
    return n > 0;
  }

  private async assertLedgerRight(user: AuthUser, antennaId: string | null) {
    if (!(await this.hasLedgerRight(user, antennaId))) {
      throw new ForbiddenException("Comptabiliser un fonds dans la caisse est réservé au bureau ou à l'administrateur chargé des cotisations de l'antenne.");
    }
  }

  /** Vérifie qu'un financement peut être comptabilisé (réglage, type, antenne, droit). */
  private async assertCanPost(user: AuthUser, project: ProjectCore, funderType: string) {
    const settings = await this.ledgerSettings(user.associationId);
    const reason = fundingLedgerBlockReason(settings, funderType, project.antennaId);
    if (reason) throw new BadRequestException(reason);
    await this.assertLedgerRight(user, project.antennaId);
  }

  /** Crée l'écriture de caisse du financement (DANS la transaction) et la lie. */
  private async postLedger(
    tx: Tx,
    user: AuthUser,
    project: ProjectCore,
    f: { id: string; funderName: string; amount: Prisma.Decimal | number; currency: string; receivedAt: Date | null; note: string | null },
  ) {
    const entry = await tx.ledgerEntry.create({
      data: {
        associationId: user.associationId,
        antennaId: project.antennaId,
        projectId: project.id,
        type: LedgerEntryType.DONATION_IN,
        amount: new Prisma.Decimal(f.amount),
        currency: f.currency as Prisma.LedgerEntryUncheckedCreateInput['currency'],
        title: `Financement projet : ${f.funderName}`.slice(0, 200),
        description: f.note ?? `Fonds reçus pour « ${project.title} »`,
        effectiveDate: f.receivedAt ?? new Date(),
        referenceCode: `FUND-${f.id}`,
        createdByUserId: user.id,
      },
    });
    await tx.projectFunding.update({ where: { id: f.id }, data: { ledgerEntryId: entry.id } });
    return entry.id;
  }

  private async unpostLedger(tx: Tx, user: AuthUser, ledgerEntryId: string) {
    await tx.ledgerEntry.deleteMany({ where: { id: ledgerEntryId, associationId: user.associationId } });
  }

  // ─── Lecture ───────────────────────────────────────────────────────────────

  async list(user: AuthUser, projectId: string) {
    const project = await this.access.loadVisible(user, projectId);
    const rows = await this.prisma.projectFunding.findMany({
      where: { projectId, associationId: user.associationId },
      orderBy: [{ createdAt: 'desc' }],
      take: MAX_FUNDINGS,
    });
    const summary = computeFundingSummary({
      planned: project.budgetAmount !== null ? Number(project.budgetAmount) : null,
      currency: this.currencyOf(project),
      rows: rows.map((r) => ({ status: r.status, currency: r.currency, amount: Number(r.amount) })),
    });
    const canSeeDetail = this.access.isAdmin(user);
    const settings = canSeeDetail ? await this.ledgerSettings(user.associationId) : null;
    const canPostLedger = canSeeDetail && !!settings?.enabled && !!project.antennaId && (await this.hasLedgerRight(user, project.antennaId));
    return {
      summary,
      canManage: canSeeDetail,
      ledger: settings
        ? { enabled: settings.enabled, defaultChecked: settings.defaultChecked, excludedTypes: settings.excludedTypes, canPost: canPostLedger, hasAntenna: !!project.antennaId }
        : null,
      items: canSeeDetail ? rows.map((r) => this.shape(r)) : [],
    };
  }

  // ─── Écriture ──────────────────────────────────────────────────────────────

  async create(user: AuthUser, projectId: string, body: Record<string, unknown>) {
    const project = await this.access.loadManageable(user, projectId);
    this.access.assertWritable(project);

    const funderName = cleanText(body.funderName, 'Le nom du financeur', { required: true, max: 160 }) as string;
    const funderType = parseFunderType(body.funderType) ?? 'OTHER';
    const amount = positiveAmount(body.amount);
    const note = cleanText(body.note, 'La note', { max: 500 }) ?? null;
    const status = body.status === 'PLEDGED' ? ProjectFundingStatus.PLEDGED : ProjectFundingStatus.RECEIVED;
    const now = new Date();
    const receivedAt = status === ProjectFundingStatus.RECEIVED ? optionalDate(body.receivedAt, 'La date de réception') ?? now : null;
    const expectedAt = status === ProjectFundingStatus.PLEDGED ? optionalDate(body.expectedAt, 'La date prévue') ?? null : null;
    const currency = this.currencyOf(project) as Prisma.ProjectFundingCreateInput['currency'];
    // Comptabilisation : seulement pour un fonds déjà REÇU (une promesse se comptabilise à l'encaissement).
    const wantsPost = body.postToLedger === true && status === ProjectFundingStatus.RECEIVED;
    if (wantsPost) await this.assertCanPost(user, project, funderType);

    const created = await this.prisma.$transaction(async (tx) => {
      await this.lockProject(tx, projectId);
      const count = await tx.projectFunding.count({ where: { projectId } });
      if (count >= MAX_FUNDINGS) throw new BadRequestException(`${MAX_FUNDINGS} financements maximum par projet.`);

      // Conserve le montant « collecté » saisi à la main avant le suivi des financeurs.
      if (count === 0) {
        const fresh = await tx.project.findUniqueOrThrow({ where: { id: projectId }, select: { amountRaised: true } });
        if (fresh.amountRaised && Number(fresh.amountRaised) > 0) {
          await tx.projectFunding.create({
            data: {
              projectId,
              associationId: user.associationId,
              funderType: 'OTHER',
              funderName: 'Solde saisi avant le suivi des financeurs',
              amount: fresh.amountRaised,
              currency,
              status: ProjectFundingStatus.RECEIVED,
              receivedAt: now,
              createdByUserId: user.id,
            },
          });
        }
      }

      const row = await tx.projectFunding.create({
        data: {
          projectId,
          associationId: user.associationId,
          funderType,
          funderName,
          amount: new Prisma.Decimal(amount),
          currency,
          status,
          expectedAt,
          receivedAt,
          note,
          createdByUserId: user.id,
        },
      });
      if (wantsPost) await this.postLedger(tx, user, project, row);
      await this.syncRaised(tx, project);
      return wantsPost ? tx.projectFunding.findUniqueOrThrow({ where: { id: row.id } }) : row;
    });

    await this.logAudit(user, created.id, { action: 'FUNDING_CREATE', projectId, amount, status, ledger: !!created.ledgerEntryId });
    return this.shape(created);
  }

  private async loadForWrite(user: AuthUser, fundingId: string) {
    const f = await this.prisma.projectFunding.findFirst({ where: { id: fundingId, associationId: user.associationId } });
    if (!f) throw new NotFoundException('Financement introuvable.');
    const project = await this.access.loadManageable(user, f.projectId);
    this.access.assertWritable(project);
    return { f, project };
  }

  async update(user: AuthUser, fundingId: string, body: Record<string, unknown>) {
    const { f, project } = await this.loadForWrite(user, fundingId);
    const data: Prisma.ProjectFundingUpdateInput = {};
    if (body.funderName !== undefined) data.funderName = cleanText(body.funderName, 'Le nom du financeur', { required: true, max: 160 }) as string;
    const type = parseFunderType(body.funderType);
    if (type) data.funderType = type;
    if (body.amount !== undefined) data.amount = new Prisma.Decimal(positiveAmount(body.amount));
    const note = cleanText(body.note, 'La note', { max: 500 });
    if (note !== undefined) data.note = note;
    const expectedAt = optionalDate(body.expectedAt, 'La date prévue');
    if (expectedAt !== undefined) data.expectedAt = expectedAt;
    const receivedAt = optionalDate(body.receivedAt, 'La date de réception');
    if (receivedAt !== undefined && f.status === ProjectFundingStatus.RECEIVED) data.receivedAt = receivedAt ?? f.receivedAt;

    // Caisse : (dé)comptabiliser sur demande ; un financement déjà comptabilisé garde son écriture alignée.
    const wantPost = typeof body.postToLedger === 'boolean' ? body.postToLedger : undefined;
    const ledgerId = f.ledgerEntryId;
    const isPosted = !!ledgerId;
    const effType = (data.funderType as string | undefined) ?? f.funderType;
    if (wantPost === true && !isPosted) {
      if (f.status !== ProjectFundingStatus.RECEIVED) throw new ConflictException('Seul un fonds déjà reçu peut être comptabilisé : encaisse d’abord la promesse.');
      await this.assertCanPost(user, project, effType);
    }
    if (isPosted && data.funderType !== undefined && wantPost !== false) {
      // Un fonds déjà comptabilisé ne peut pas devenir d'un type exclu (ex. ANTENNA) sans être décomptabilisé.
      const reason = fundingLedgerBlockReason(await this.ledgerSettings(user.associationId), effType, project.antennaId);
      if (reason) throw new BadRequestException(`${reason} Décomptabilise d’abord ce financement.`);
    }
    const touchesMoney = data.amount !== undefined || data.receivedAt !== undefined || data.funderName !== undefined;
    if (isPosted && (wantPost === false || touchesMoney)) await this.assertLedgerRight(user, project.antennaId);

    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockProject(tx, f.projectId);
      const row = await tx.projectFunding.update({ where: { id: f.id }, data });
      if (isPosted && ledgerId) {
        if (wantPost === false) {
          await tx.projectFunding.update({ where: { id: f.id }, data: { ledgerEntryId: null } });
          await this.unpostLedger(tx, user, ledgerId);
        } else if (touchesMoney) {
          await tx.ledgerEntry.updateMany({
            where: { id: ledgerId, associationId: user.associationId },
            data: {
              amount: row.amount,
              effectiveDate: row.receivedAt ?? new Date(),
              title: `Financement projet : ${row.funderName}`.slice(0, 200),
            },
          });
        }
      } else if (wantPost === true) {
        await this.postLedger(tx, user, project, row);
      }
      await this.syncRaised(tx, project);
      return tx.projectFunding.findUniqueOrThrow({ where: { id: f.id } });
    });
    await this.logAudit(user, f.id, { action: 'FUNDING_UPDATE', projectId: f.projectId, ledger: !!updated.ledgerEntryId });
    return this.shape(updated);
  }

  /** Encaisse une promesse (PLEDGED → RECEIVED), de façon atomique. */
  async receive(user: AuthUser, fundingId: string, body: Record<string, unknown>) {
    const { f, project } = await this.loadForWrite(user, fundingId);
    const receivedAt = optionalDate(body.receivedAt, 'La date de réception') ?? new Date();
    const wantsPost = body.postToLedger === true;
    if (wantsPost) await this.assertCanPost(user, project, f.funderType);

    await this.prisma.$transaction(async (tx) => {
      await this.lockProject(tx, f.projectId);
      const res = await tx.projectFunding.updateMany({
        where: { id: f.id, associationId: user.associationId, status: ProjectFundingStatus.PLEDGED },
        data: { status: ProjectFundingStatus.RECEIVED, receivedAt },
      });
      if (res.count !== 1) throw new ConflictException('Cette promesse a déjà été encaissée.');
      if (wantsPost) await this.postLedger(tx, user, project, { ...f, receivedAt });
      await this.syncRaised(tx, project);
    });
    await this.logAudit(user, f.id, { action: 'FUNDING_RECEIVE', projectId: f.projectId, ledger: wantsPost });
    return this.shape(await this.prisma.projectFunding.findUniqueOrThrow({ where: { id: f.id } }));
  }

  async remove(user: AuthUser, fundingId: string) {
    const { f, project } = await this.loadForWrite(user, fundingId);
    if (f.ledgerEntryId) await this.assertLedgerRight(user, project.antennaId);
    await this.prisma.$transaction(async (tx) => {
      await this.lockProject(tx, f.projectId);
      const res = await tx.projectFunding.deleteMany({ where: { id: f.id, associationId: user.associationId } });
      if (res.count !== 1) throw new ConflictException('Ce financement vient déjà d’être supprimé.');
      if (f.ledgerEntryId) await this.unpostLedger(tx, user, f.ledgerEntryId);
      await this.syncRaised(tx, project);
    });
    await this.logAudit(user, f.id, { action: 'FUNDING_DELETE', projectId: f.projectId, ledger: !!f.ledgerEntryId });
    return { ok: true };
  }
}
