// backend/src/modules/projects/projects.service.ts
//
// v1.2 — 🔥 CORRIGÉ (audit des projets) : approbation / rejet d'une proposition : statut vérifié et réservé de façon
//   atomique (409 si déjà traitée — une proposition rejetée pouvait être approuvée, une approuvée deux fois →
//   doublon / erreur 500 sur `sourceProposalId`), devise du projet = celle de l'antenne ; createProject() : liste
//   blanche des champs (`...data` écrivait tout le corps de la requête en base), montants / dates validés ;
//   deleteProject() refuse (409) un projet qui porte fiches de suivi, votes, écritures ou dépenses.
//
// v1.1 — 🔥 CORRIGÉ (cloisonnement par antenne) : listProjects() accepte une LISTE d'antennes ; approveProposal()
//   / rejectProposal() acceptent un périmètre d'antennes (ANTENNA_ADMIN → 404 hors périmètre) ; createProject()
//   vérifie que l'antenne indiquée appartient à l'association (plus de rattachement à l'antenne d'une autre
//   association). Appelants existants (sans périmètre) inchangés.
//
import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { 
  ProjectStatus, 
  ProposalStatus, 
  NotificationType, 
  Prisma, 
  UserRole 
} from '@prisma/client';
import { memberMapper } from '../member/member.mapper';
import { antennaWhere } from '../../common/utils/antenna-scope.util';
import { assertProjectDeletable, datePatch, moneyPatch, normalizeProjectStatus, resolveProjectCurrency } from '../project-finance/projects-policy';

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // ─── PROPOSITIONS (MEMBRES) ─────────────────────────────────────────

  async submitProposal(userId: string, associationId: string, antennaId: string, data: any) {
    const proposal = await this.prisma.projectProposal.create({
      data: {
        title: data.title,
        description: data.description,
        estimatedBudget: data.estimatedBudget ? new Prisma.Decimal(data.estimatedBudget) : null,
        authorUserId: userId,
        associationId,
        antennaId,
        status: ProposalStatus.SUBMITTED,
      },
      include: { author: true }
    });

    await this.notifications.notifyAntennaAdmins(
      antennaId,
      associationId,
      `Nouvelle proposition : "${proposal.title}" soumise par ${proposal.author.firstName}.`,
      NotificationType.PROJECT_PROPOSAL_SUBMITTED,
      { proposalId: proposal.id }
    );

    return proposal;
  }

  async approveProposal(proposalId: string, associationId: string, adminId: string, reviewComment?: string, antennaScope?: string[]) {
    const proposal = await this.prisma.projectProposal.findUnique({
      where: { id: proposalId, associationId },
    });

    if (!proposal) throw new NotFoundException("Proposition introuvable ou vous n'avez pas les droits.");
    if (antennaScope && (!proposal.antennaId || !antennaScope.includes(proposal.antennaId))) {
      throw new NotFoundException("Proposition introuvable ou vous n'avez pas les droits.");
    }

    const currency = await resolveProjectCurrency(this.prisma, proposal.associationId, proposal.antennaId);

    return this.prisma.$transaction(async (tx) => {
      // Réservation atomique : seule une proposition SUBMITTED / UNDER_REVIEW peut être approuvée (409 sinon).
      const claimed = await tx.projectProposal.updateMany({
        where: { id: proposalId, associationId, status: { in: [ProposalStatus.SUBMITTED, ProposalStatus.UNDER_REVIEW] } },
        data: {
          status: ProposalStatus.APPROVED,
          reviewedByUserId: adminId,
          reviewedAt: new Date(),
          reviewComment,
        },
      });
      if (claimed.count !== 1) throw new ConflictException('Cette proposition a déjà été traitée.');
      const updated = await tx.projectProposal.findUniqueOrThrow({ where: { id: proposalId } });

      const project = await tx.project.create({
        data: {
          associationId: proposal.associationId,
          antennaId: proposal.antennaId,
          title: proposal.title,
          description: proposal.description,
          budgetAmount: proposal.estimatedBudget,
          currency,
          status: ProjectStatus.APPROVED,
          sourceProposalId: proposal.id,
          createdByUserId: adminId,
        },
      });

      await this.notifications.createForUser({
        associationId: proposal.associationId,
        userId: proposal.authorUserId,
        message: `Félicitations ! Votre projet "${proposal.title}" a été approuvé.`,
        type: NotificationType.PROJECT_PROPOSAL_APPROVED,
      });

      return { proposal: updated, project };
    });
  }

  async rejectProposal(proposalId: string, associationId: string, adminId: string, reviewComment: string, antennaScope?: string[]) {
    const proposal = await this.prisma.projectProposal.findUnique({
      where: { id: proposalId, associationId },
    });

    if (!proposal) throw new NotFoundException("Proposition introuvable ou vous n'avez pas les droits.");
    if (antennaScope && (!proposal.antennaId || !antennaScope.includes(proposal.antennaId))) {
      throw new NotFoundException("Proposition introuvable ou vous n'avez pas les droits.");
    }

    const claimed = await this.prisma.projectProposal.updateMany({
      where: { id: proposalId, associationId, status: { in: [ProposalStatus.SUBMITTED, ProposalStatus.UNDER_REVIEW] } },
      data: {
        status: ProposalStatus.REJECTED,
        reviewedByUserId: adminId,
        reviewedAt: new Date(),
        reviewComment,
      },
    });
    if (claimed.count !== 1) throw new ConflictException('Cette proposition a déjà été traitée.');
    const updated = await this.prisma.projectProposal.findUniqueOrThrow({ where: { id: proposalId } });

    await this.notifications.createForUser({
      associationId: proposal.associationId,
      userId: proposal.authorUserId,
      message: `Votre projet "${proposal.title}" a été refusé. Motif : ${reviewComment}`,
      type: NotificationType.PROJECT_PROPOSAL_REJECTED,
    });

    return updated;
  }

  // ─── GESTION DES PROJETS (ADMIN / SUPER-ADMIN / MEMBER) ───────────────

  async listProjects(params: { associationId: string; antennaId?: string | string[]; q?: string; status?: ProjectStatus; page: number; pageSize: number }) {
    const skip = (params.page - 1) * params.pageSize;
    
    const where: Prisma.ProjectWhereInput = {
      associationId: params.associationId,
      ...(params.status ? { status: params.status } : {}),
    };

    const andConditions: Prisma.ProjectWhereInput[] = [];

    // 🔥 CORRECTION : Règle de visibilité partagée
    if (Array.isArray(params.antennaId) || params.antennaId) {
      andConditions.push({
        OR: [
          { antennaId: antennaWhere(params.antennaId) },
          { status: { notIn: [ProjectStatus.PROPOSED, ProjectStatus.UNDER_REVIEW] } }
        ]
      });
    }

    if (params.q) {
      andConditions.push({
        OR: [
          { title: { contains: params.q, mode: 'insensitive' } },
          { description: { contains: params.q, mode: 'insensitive' } }
        ]
      });
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const [items, total] = await Promise.all([
      this.prisma.project.findMany({
        where,
        skip,
        take: params.pageSize,
        orderBy: { createdAt: 'desc' },
        include: { antenna: true, attachments: { include: { file: true } } },
      }),
      this.prisma.project.count({ where }),
    ]);

    return {
      items: items.map(p => memberMapper.project(p)),
      total,
      page: params.page,
      pageSize: params.pageSize,
    };
  }

  async createProject(adminId: string, associationId: string, antennaId: string, data: any) {
    if (antennaId) {
      const antenna = await this.prisma.antenna.findFirst({ where: { id: antennaId, associationId }, select: { id: true } });
      if (!antenna) throw new BadRequestException("Antenne introuvable dans votre association.");
    }
    if (typeof data?.title !== 'string' || !data.title.trim()) throw new BadRequestException('Le titre du projet est obligatoire.');
    const currency = await resolveProjectCurrency(this.prisma, associationId, antennaId, data.currency);
    // Liste blanche des champs : avant, `...data` recopiait tout le corps de la requête (id, managerUserId,
    // sourceProposalId, archivedAt…) dans la base.
    const project = await this.prisma.project.create({
      data: {
        associationId,
        antennaId,
        title: data.title.trim(),
        summary: data.summary,
        description: data.description ?? data.summary ?? '',
        locationText: data.locationText,
        promoterName: data.promoterName,
        targetBeneficiaries: data.targetBeneficiaries,
        populationImpact: data.populationImpact,
        environmentalImpact: data.environmentalImpact,
        implementationMethod: data.implementationMethod,
        risksAndMitigation: data.risksAndMitigation,
        specificObjectives: data.specificObjectives,
        expectedResults: data.expectedResults,
        successIndicators: data.successIndicators,
        startDate: datePatch(data.startsAt ?? data.startDate, 'Date de début') ?? null,
        endDate: datePatch(data.endsAt ?? data.endDate, 'Date de fin') ?? null,
        budgetAmount: moneyPatch(data.budgetPlanned ?? data.budgetAmount, 'Budget prévu') ?? null,
        currency,
        createdByUserId: adminId,
        status: normalizeProjectStatus(data.status) ?? ProjectStatus.APPROVED,
      },
    });

    await this.notifications.notifySuperAdmins(
      associationId,
      `Un nouveau projet officiel "${project.title}" a été lancé.`,
      NotificationType.PROJECT_CREATED
    );

    return project;
  }

  async deleteProject(id: string, associationId: string) {
    const project = await this.prisma.project.findUnique({ where: { id, associationId } });
    if (!project) throw new NotFoundException("Projet introuvable ou vous n'avez pas les droits de le supprimer.");
    await assertProjectDeletable(this.prisma, id);
    return this.prisma.project.delete({ where: { id } });
  }
}