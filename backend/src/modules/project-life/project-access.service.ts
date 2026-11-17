// backend/src/modules/project-life/project-access.service.ts
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : règles d'accès COMMUNES aux sous-modules journal / jalons /
//   financeurs / avancement, pour qu'elles ne divergent jamais.
//   • lecture : même visibilité que la liste des projets (associationId du JWT ; brouillons / « à valider »
//     réservés à leur antenne ; un membre ne voit que les projets `isPublicToMembers`) ;
//   • écriture : SUPER_ADMIN / SYSTEM_ADMIN partout ; ANTENNA_ADMIN sur ses antennes ET avec le droit
//     `canManageProjects` ; le RESPONSABLE du projet (managerUserId) peut tenir le journal et les jalons
//     (jamais les finances) ;
//   • un projet archivé ou annulé est figé.
//
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ProjectStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { resolveAntennaScope } from '../../common/utils/antenna-scope.util';

export const ADMIN_ROLES: UserRole[] = [UserRole.SUPER_ADMIN, UserRole.SYSTEM_ADMIN, UserRole.ANTENNA_ADMIN];

const PROJECT_CORE_SELECT = {
  id: true,
  associationId: true,
  antennaId: true,
  title: true,
  status: true,
  currency: true,
  budgetAmount: true,
  amountRaised: true,
  amountSpent: true,
  startDate: true,
  endDate: true,
  managerUserId: true,
  createdByUserId: true,
  isPublicToMembers: true,
} satisfies Prisma.ProjectSelect;

export type ProjectCore = Prisma.ProjectGetPayload<{ select: typeof PROJECT_CORE_SELECT }>;

@Injectable()
export class ProjectAccessService {
  constructor(private readonly prisma: PrismaService) {}

  isAdmin(user: AuthUser): boolean {
    return ADMIN_ROLES.includes(user.role);
  }

  /** Antennes gérables (undefined = toutes). ANTENNA_ADMIN : affectations actives avec `canManageProjects`. */
  async manageScope(user: AuthUser): Promise<string[] | undefined> {
    if (!this.isAdmin(user)) throw new ForbiddenException('Accès réservé aux administrateurs.');
    if (user.role !== UserRole.ANTENNA_ADMIN) return undefined;
    const rows = await this.prisma.antennaAdminAssignment.findMany({
      where: { adminUserId: user.id, isActive: true, canManageProjects: true },
      select: { antennaId: true },
    });
    const ids = rows.map((r) => r.antennaId);
    if (ids.length === 0) throw new ForbiddenException("Vous n'avez pas le droit de gérer les projets.");
    return ids;
  }

  /** Projet lisible par l'utilisateur (même règle que la liste), sinon 404. */
  async loadVisible(user: AuthUser, projectId: string): Promise<ProjectCore> {
    const where: Prisma.ProjectWhereInput = { id: projectId, associationId: user.associationId };
    if (user.role === UserRole.MEMBER) where.isPublicToMembers = true;
    const scope = resolveAntennaScope(user);
    if (scope) {
      where.AND = [
        { OR: [{ antennaId: { in: scope } }, { status: { notIn: [ProjectStatus.PROPOSED, ProjectStatus.UNDER_REVIEW] } }] },
      ];
    }
    const project = await this.prisma.project.findFirst({ where, select: PROJECT_CORE_SELECT });
    if (!project) throw new NotFoundException('Projet introuvable.');
    return project;
  }

  /**
   * Projet sur lequel l'utilisateur peut ÉCRIRE. `allowManager` : le responsable du projet (même simple membre)
   * est admis (journal, jalons) ; sinon administrateurs seulement (financeurs).
   */
  async loadManageable(user: AuthUser, projectId: string, opts: { allowManager?: boolean } = {}): Promise<ProjectCore> {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, associationId: user.associationId },
      select: PROJECT_CORE_SELECT,
    });
    if (!project) throw new NotFoundException('Projet introuvable.');

    if (this.isAdmin(user)) {
      const scope = await this.manageScope(user);
      if (scope && (!project.antennaId || !scope.includes(project.antennaId))) {
        throw new NotFoundException('Projet introuvable.');
      }
      return project;
    }
    if (opts.allowManager && project.managerUserId === user.id) return project;
    throw new ForbiddenException("Vous n'avez pas le droit de modifier ce projet.");
  }

  /** Droit d'écriture (sans lever d'exception) : sert à piloter l'affichage des boutons côté web. */
  async can(user: AuthUser, project: Pick<ProjectCore, 'id' | 'status'>, opts: { allowManager?: boolean } = {}): Promise<boolean> {
    if (project.status === ProjectStatus.ARCHIVED || project.status === ProjectStatus.CANCELLED) return false;
    try {
      await this.loadManageable(user, project.id, opts);
      return true;
    } catch {
      return false;
    }
  }

  /** Un projet archivé ou annulé est figé. */
  assertWritable(project: Pick<ProjectCore, 'status'>): void {
    if (project.status === ProjectStatus.ARCHIVED || project.status === ProjectStatus.CANCELLED) {
      throw new ConflictException('Ce projet est archivé ou annulé : il ne peut plus être modifié.');
    }
  }
}
