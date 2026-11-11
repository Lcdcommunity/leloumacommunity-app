// backend/src/modules/events/events.module.ts
//
// v1.1 — 🆕 enregistre EventNotificationsService (avis de modification + rappels),
//   EventRemindersController (GET /jobs/run-event-reminders, cron externe) et
//   EventRemindersScheduler (cron interne toutes les 10 min).
//
import { Module } from '@nestjs/common';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';
import { EventNotificationsService } from './event-notifications.service';
import { EventRemindersController } from './event-reminders.controller';
import { EventRemindersScheduler } from './event-reminders.scheduler';
import { PrismaModule } from '../../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { MailModule } from '../../common/services/mail.module'; // 🔥 AJOUT : rend MailService injectable dans EventsService

@Module({
  imports: [PrismaModule, NotificationsModule, MailModule], // 🔥 AJOUT ICI
  controllers: [EventsController, EventRemindersController],
  providers: [EventsService, EventNotificationsService, EventRemindersScheduler],
  exports: [EventsService],
})
export class EventsModule {}
