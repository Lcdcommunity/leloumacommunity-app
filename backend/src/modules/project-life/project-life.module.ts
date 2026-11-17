// backend/src/modules/project-life/project-life.module.ts
//
// v1.0 — 🆕 NOUVEAU (enrichissement des projets) : module isolé « vie du projet » (journal d'avancement, jalons,
//   financeurs / fonds collectés, indicateurs de cohérence). À importer dans app.module.ts.
//
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuditModule } from '../audit/audit.module';
import { ProjectFinanceModule } from '../project-finance/project-finance.module';
import { ProjectLifeController } from './project-life.controller';
import { ProjectAccessService } from './project-access.service';
import { ProjectJournalService } from './project-journal.service';
import { ProjectMilestonesService } from './project-milestones.service';
import { ProjectFundingsService } from './project-fundings.service';
import { ProjectProgressService } from './project-progress.service';

@Module({
  imports: [PrismaModule, NotificationsModule, AuditModule, ProjectFinanceModule],
  controllers: [ProjectLifeController],
  providers: [ProjectAccessService, ProjectJournalService, ProjectMilestonesService, ProjectFundingsService, ProjectProgressService],
  exports: [ProjectAccessService],
})
export class ProjectLifeModule {}
