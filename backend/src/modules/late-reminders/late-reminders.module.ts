// backend/src/modules/late-reminders/late-reminders.module.ts
//
// v1.0 — 🆕 NOUVEAU : module isolé des relances de cotisation en retard (push hebdomadaire + bandeau).
//   ElectionEligibilityService (calcul du retard, sans état) est instancié ici plutôt qu'importé depuis
//   ElectionsModule : aucun module existant n'est modifié (prod).
//
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ElectionEligibilityService } from '../elections/election-eligibility.service';
import {
  LateRemindersAdminController,
  LateRemindersJobsController,
  LateRemindersMemberController,
} from './late-reminders.controller';
import { LateRemindersService } from './late-reminders.service';

@Module({
  imports: [PrismaModule, NotificationsModule],
  controllers: [LateRemindersMemberController, LateRemindersAdminController, LateRemindersJobsController],
  providers: [LateRemindersService, ElectionEligibilityService],
})
export class LateRemindersModule {}
