// backend/src/modules/project-finance/project-finance.module.ts
//
// v1.0 — 🆕 NOUVEAU (audit des projets) : module isolé (budget réalisé, rattachement des dépenses, statuts).
//   À importer dans app.module.ts.
//
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuditModule } from '../audit/audit.module';
import { ProjectFinanceController } from './project-finance.controller';
import { ProjectFinanceService } from './project-finance.service';

@Module({
  imports: [PrismaModule, NotificationsModule, AuditModule],
  controllers: [ProjectFinanceController],
  providers: [ProjectFinanceService],
  exports: [ProjectFinanceService],
})
export class ProjectFinanceModule {}
