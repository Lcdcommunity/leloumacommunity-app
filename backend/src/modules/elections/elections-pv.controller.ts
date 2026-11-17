// backend/src/modules/elections/elections-pv.controller.ts
//
// v1.0 — 🆕 NOUVEAU : GET /super-admin/elections/:id/pv.pdf — procès-verbal du scrutin (SUPER_ADMIN, son
//   association uniquement). Lecture seule ; fichier isolé (le contrôleur d'administration existant n'est
//   pas touché pour cette route).
//
import { Controller, Get, NotFoundException, Param, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { ElectionsService } from './elections.service';
import { renderElectionPv } from './elections-pv.pdf';

function safeFileName(base: string): string {
  const slug = base
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'scrutin'}.pdf`;
}

@Controller('super-admin/elections')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class ElectionsPvController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly elections: ElectionsService,
  ) {}

  @Get(':id/pv.pdf')
  async pv(@CurrentUser() user: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const election = await this.prisma.election.findFirst({
      where: { id, associationId: user.associationId },
      include: { association: { select: { name: true } } },
    });
    if (!election) throw new NotFoundException('Élection introuvable.');

    const positions = await this.elections.getLiveResults(id, user.associationId, UserRole.SUPER_ADMIN);
    const buf = await renderElectionPv({
      associationName: election.association.name,
      title: election.title,
      description: election.description,
      status: election.status,
      startsAt: election.startsAt,
      endsAt: election.endsAt,
      blankVoteEnabled: election.blankVoteEnabled,
      quorumPercent: election.quorumPercent,
      maxLateMonths: election.maxLateMonths,
      positions,
    });

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${safeFileName(`pv-${election.title}`)}"`,
      'Content-Length': buf.length,
      'Cache-Control': 'private, no-store',
    });
    res.end(buf);
  }
}
