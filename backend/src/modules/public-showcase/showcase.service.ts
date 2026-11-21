// backend/src/modules/public-showcase/showcase.service.ts
//
// v1.1 — 📷 PHOTO RÉELLE : chaque projet expose UNE vraie photo (couverture ; à défaut 1re image de la galerie ;
//   à défaut dernière image du journal), jamais d'illustration — `mainPhotos()`. Sans photo : null.
//
// v1.0 — 🆕 NOUVEAU : vitrine publique des projets, PAR association (remplace les 6 cartes écrites en dur
//   dans la page d'accueil, qui appartenaient toutes à Lelouma Community).
//   • Lecture publique par domaine / code (même résolution que /public/theme) : champs minimaux seulement
//     (titre, texte court, statut, lieu, photo, avancement, dates) — jamais de budget ni de montant ;
//   • Administration (SUPER_ADMIN) : réglages + liste des projets + case « afficher sur la page d'accueil ».
//   Les statuts affichés sont ceux du projet (Proposé, Validé, En cours, Terminé…) : les mettre à jour
//   ailleurs (fiche projet) met à jour la vitrine, sans double saisie. Cache mémoire 30 s (lecture publique).
//
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { normalizeDomain } from '../../common/utils/domain.util';
import { computeProjectProgress } from '../project-life/project-life-policy';
import {
  MAX_MANUAL_IDS,
  PUBLIC_STATUS_LABEL,
  PUBLISHABLE_STATUSES,
  SHOWCASE_SETTING_KEY,
  buildExcerpt,
  isShownBy,
  resolveShowcaseSettings,
  sortForShowcase,
  type ShowcaseSettings,
} from './showcase-policy';

const CACHE_MS = 30_000;

@Injectable()
export class ShowcaseService {
  private readonly cache = new Map<string, { at: number; value: unknown }>();

  constructor(private readonly prisma: PrismaService) {}

  private async loadSettings(associationId: string): Promise<ShowcaseSettings> {
    const row = await this.prisma.associationSetting.findUnique({
      where: { associationId_key: { associationId, key: SHOWCASE_SETTING_KEY } },
      select: { value: true },
    });
    return resolveShowcaseSettings(row?.value);
  }

  private async storeSettings(user: AuthUser, settings: ShowcaseSettings): Promise<void> {
    await this.prisma.associationSetting.upsert({
      where: { associationId_key: { associationId: user.associationId, key: SHOWCASE_SETTING_KEY } },
      create: {
        associationId: user.associationId,
        key: SHOWCASE_SETTING_KEY,
        value: settings as unknown as object,
        description: 'Vitrine publique des projets (page d\'accueil)',
        updatedByUserId: user.id,
      },
      update: { value: settings as unknown as object, updatedByUserId: user.id },
    });
    this.cache.delete(user.associationId);
  }

  /* ───────────────────────── Public ───────────────────────── */

  async getPublic(domain?: string, code?: string) {
    const cleanDomain = normalizeDomain(domain);
    const cleanCode = typeof code === 'string' && code.trim() ? code.trim().slice(0, 60) : undefined;
    if (!cleanDomain && !cleanCode) {
      throw new NotFoundException("Veuillez fournir un domaine ou un code d'association.");
    }
    const association = await this.prisma.association.findFirst({
      where: {
        isActive: true,
        OR: [cleanDomain ? { domainName: cleanDomain } : undefined, cleanCode ? { code: cleanCode } : undefined].filter(Boolean) as any,
      },
      select: { id: true },
    });
    if (!association) throw new NotFoundException('Association introuvable ou inactive.');

    const hit = this.cache.get(association.id);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;

    const settings = await this.loadSettings(association.id);
    if (!settings.enabled) {
      const off = { enabled: false, total: 0, items: [] as unknown[] };
      this.cache.set(association.id, { at: Date.now(), value: off });
      return off;
    }

    const rows = await this.prisma.project.findMany({
      where: {
        associationId: association.id,
        archivedAt: null,
        status: { in: settings.statuses as any },
        ...(settings.mode === 'MANUAL' ? { id: { in: settings.projectIds } } : { isPublicToMembers: true }),
      },
      take: 80,
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        title: true,
        summary: true,
        description: true,
        status: true,
        locationText: true,
        startDate: true,
        endDate: true,
        targetDate: true,
        updatedAt: true,
        coverImageFile: { select: { url: true } },
      },
    });

    const picked = sortForShowcase<(typeof rows)[number]>(rows).slice(0, settings.maxItems);
    const ids = picked.map((p) => p.id);
    const photos = await this.mainPhotos(picked);
    const [updates, milestones] = ids.length
      ? await Promise.all([
          this.prisma.projectUpdate.findMany({
            where: { projectId: { in: ids }, published: true, progressPercent: { not: null } },
            orderBy: { createdAt: 'desc' },
            take: ids.length * 6,
            select: { projectId: true, progressPercent: true, createdAt: true },
          }),
          this.prisma.projectMilestone.findMany({
            where: { projectId: { in: ids } },
            select: { projectId: true, id: true, title: true, dueDate: true, completedAt: true },
          }),
        ])
      : [[], []];

    const now = new Date();
    const items = picked.map((p) => {
      const lastUpdate = updates.find((u) => u.projectId === p.id);
      const progress = computeProjectProgress({
        status: p.status,
        startDate: p.startDate,
        endDate: p.endDate ?? p.targetDate,
        journalPercent: lastUpdate?.progressPercent ?? null,
        lastJournalAt: lastUpdate?.createdAt ?? null,
        milestones: milestones.filter((m) => m.projectId === p.id),
        budgetPercent: null,
        fundingCoveragePercent: null,
        now,
      });
      return {
        id: p.id,
        title: p.title,
        excerpt: buildExcerpt(p.summary, p.description),
        status: p.status,
        statusLabel: PUBLIC_STATUS_LABEL[p.status] ?? p.status,
        location: p.locationText || null,
        coverImageUrl: photos.get(p.id) ?? null,
        progressPercent: progress.progressPercent,
        startDate: p.startDate ? p.startDate.toISOString() : null,
        endDate: (p.endDate ?? p.targetDate) ? (p.endDate ?? p.targetDate)!.toISOString() : null,
      };
    });

    const value = { enabled: true, total: rows.length, items };
    this.cache.set(association.id, { at: Date.now(), value });
    return value;
  }

  /**
   * Photo principale RÉELLE de chaque projet : 1) la couverture choisie ; à défaut 2) la première photo de la
   * galerie du projet ; à défaut 3) la plus récente photo d'une publication du journal. Jamais d'illustration.
   */
  private async mainPhotos(rows: Array<{ id: string; coverImageFile: { url: string | null } | null }>): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const missing: string[] = [];
    for (const r of rows) {
      const u = r.coverImageFile?.url;
      if (u) out.set(r.id, u);
      else missing.push(r.id);
    }
    if (missing.length === 0) return out;
    const gallery = await this.prisma.projectAttachment.findMany({
      where: { projectId: { in: missing }, file: { mimeType: { startsWith: 'image/' }, url: { not: null } } },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { projectId: true, file: { select: { url: true } } },
    });
    for (const g of gallery) {
      if (!out.has(g.projectId) && g.file.url) out.set(g.projectId, g.file.url);
    }
    const still = missing.filter((id) => !out.has(id));
    if (still.length === 0) return out;
    const journal = await this.prisma.projectUpdateAttachment.findMany({
      where: {
        projectUpdate: { projectId: { in: still }, published: true },
        file: { mimeType: { startsWith: 'image/' }, url: { not: null } },
      },
      orderBy: [{ createdAt: 'desc' }],
      take: still.length * 4,
      select: { projectUpdate: { select: { projectId: true } }, file: { select: { url: true } } },
    });
    for (const j of journal) {
      const pid = j.projectUpdate.projectId;
      if (!out.has(pid) && j.file.url) out.set(pid, j.file.url);
    }
    return out;
  }

  /* ───────────────────────── Administration (bureau) ───────────────────────── */

  async getAdmin(user: AuthUser) {
    const settings = await this.loadSettings(user.associationId);
    const projects = await this.prisma.project.findMany({
      where: { associationId: user.associationId, archivedAt: null, status: { not: 'ARCHIVED' } },
      orderBy: [{ updatedAt: 'desc' }],
      take: 500,
      select: {
        id: true,
        title: true,
        status: true,
        summary: true,
        isPublicToMembers: true,
        archivedAt: true,
        updatedAt: true,
        locationText: true,
        coverImageFile: { select: { url: true } },
      },
    });
    const photos = await this.mainPhotos(projects);
    return {
      settings,
      statuses: PUBLISHABLE_STATUSES.map((s) => ({ value: s, label: PUBLIC_STATUS_LABEL[s] })),
      projects: projects.map((p) => ({
        id: p.id,
        title: p.title,
        status: p.status,
        statusLabel: PUBLIC_STATUS_LABEL[p.status] ?? p.status,
        excerpt: buildExcerpt(p.summary, null, 110),
        location: p.locationText || null,
        coverImageUrl: photos.get(p.id) ?? null,
        isPublicToMembers: p.isPublicToMembers,
        updatedAt: p.updatedAt.toISOString(),
        shown: isShownBy(settings, p),
        selected: settings.projectIds.includes(p.id),
      })),
    };
  }

  async saveSettings(user: AuthUser, body: Record<string, unknown>) {
    const current = await this.loadSettings(user.associationId);
    const merged = resolveShowcaseSettings({ ...current, ...body, projectIds: current.projectIds });
    await this.storeSettings(user, merged);
    return this.getAdmin(user);
  }

  /** Coche / décoche un projet pour le mode MANUEL (ne change pas le mode). */
  async setProjectSelected(user: AuthUser, projectId: string, selected: boolean) {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, associationId: user.associationId },
      select: { id: true, status: true },
    });
    if (!project) throw new NotFoundException('Projet introuvable.');
    if (selected && project.status === 'ARCHIVED') {
      throw new BadRequestException('Un projet archivé ne peut pas être affiché sur la page d\'accueil.');
    }
    const current = await this.loadSettings(user.associationId);
    const has = current.projectIds.includes(projectId);
    if (selected && !has && current.projectIds.length >= MAX_MANUAL_IDS) {
      throw new BadRequestException(`Vous pouvez sélectionner ${MAX_MANUAL_IDS} projets au maximum.`);
    }
    const projectIds = selected ? (has ? current.projectIds : [...current.projectIds, projectId]) : current.projectIds.filter((i) => i !== projectId);
    await this.storeSettings(user, { ...current, projectIds });
    return this.getAdmin(user);
  }
}
