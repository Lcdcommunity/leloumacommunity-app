// backend/src/modules/project-votes/project-votes.module.ts
//
// v1.1 — 🆕 AJOUT : fournisseur `ProjectVoteEligibilityService` (condition « à jour de cotisation »).
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : module isolé du vote des membres sur un projet
//   (MEMBER_APPROVAL_PENDING). À importer dans app.module.ts.
//
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuditModule } from '../audit/audit.module';
import { ProjectFinanceModule } from '../project-finance/project-finance.module';
import { ProjectVotesController } from './project-votes.controller';
import { ProjectVotesService } from './project-votes.service';
import { ProjectVoteEligibilityService } from './project-vote-eligibility.service';

@Module({
  imports: [PrismaModule, NotificationsModule, AuditModule, ProjectFinanceModule],
  controllers: [ProjectVotesController],
  providers: [ProjectVotesService, ProjectVoteEligibilityService],
  exports: [ProjectVotesService],
})
export class ProjectVotesModule {}
