// backend/src/modules/project-tracking/project-tracking.module.ts
//
// v1.1 — 🔥 CORRIGÉ : ajout des rappels de relevés en retard (service + cron interne + route de cron
//   externe). Le mailer est instancié ici (providers) plutôt qu'importé depuis CommunicationsModule :
//   on ne modifie pas ce module existant (prod) — il ne dépend que de ConfigService (global).
//
// v1.0 — 🆕 NOUVEAU : module du suivi de projet (fiches de suivi). Module isolé.
//
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CommunicationsMailerService } from '../communications/communications-mailer.service';
import { ProjectTrackingController } from './project-tracking.controller';
import { ProjectTrackingJobsController } from './project-tracking-jobs.controller';
import { ProjectTrackingService } from './project-tracking.service';
import { ProjectTrackingRemindersService } from './project-tracking-reminders.service';

@Module({
  imports: [PrismaModule, AuditModule, NotificationsModule],
  controllers: [ProjectTrackingController, ProjectTrackingJobsController],
  providers: [ProjectTrackingService, ProjectTrackingRemindersService, CommunicationsMailerService],
})
export class ProjectTrackingModule {}
