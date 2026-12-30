// backend/src/modules/project-votes/project-votes-sync.ts
// v1.0 — 🆕 annule un vote devenu sans objet quand le statut du projet change hors du vote.
//
// v1.0 — 🆕 NOUVEAU : un vote en cours (ou clos en attente de décision) n'a de sens que tant que son projet est
//   « À valider par les membres ». Si le statut du projet est changé autrement que par « Appliquer la décision »
//   (fiche projet, formulaire de modification), le vote est ANNULÉ. Avant : il restait coincé, ni applicable ni
//   annulable, et ressurgissait avec ses anciens bulletins si le projet était re-soumis.
//
import { ProjectStatus, VoteSessionStatus } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';

export async function cancelOrphanProjectVotes(prisma: PrismaService, associationId: string, projectId?: string): Promise<void> {
  const where = {
    associationId,
    projectId: projectId ?? { not: null },
    project: { status: { not: ProjectStatus.MEMBER_APPROVAL_PENDING } },
  };
  await prisma.voteSession.updateMany({
    where: { ...where, status: VoteSessionStatus.OPEN },
    data: { status: VoteSessionStatus.CANCELLED, closedAt: new Date() },
  });
  await prisma.voteSession.updateMany({
    where: { ...where, status: VoteSessionStatus.CLOSED },
    data: { status: VoteSessionStatus.CANCELLED },
  });
}
