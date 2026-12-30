/////// backend/src/modules/admin/admin-elections.service.ts
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { closeExpiredElections } from '../elections/elections-policy';

@Injectable()
export class AdminElectionsService {
  constructor(private readonly prisma: PrismaService) {}

  async listElections(associationId: string) {
    // v1.1 — 🔥 CORRIGÉ : un scrutin terminé restait affiché « En cours » à l'admin d'antenne.
    await closeExpiredElections(this.prisma, associationId);
    return this.prisma.election.findMany({
      where: { associationId },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { positions: true } }
      }
    });
  }
}