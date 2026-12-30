// backend/src/modules/candidacies/candidacies.module.ts
//
// v1.0 — 🆕 Candidatures aux élections et annonce des résultats. Module isolé.
//
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ElectionsModule } from '../elections/elections.module';
import { MemberCandidaciesController, SuperAdminCandidaciesController } from './candidacies.controller';
import { CandidaciesService } from './candidacies.service';
import { ElectionMailerService } from './election-mailer.service';

@Module({
  imports: [PrismaModule, NotificationsModule, ElectionsModule],
  controllers: [MemberCandidaciesController, SuperAdminCandidaciesController],
  providers: [CandidaciesService, ElectionMailerService],
})
export class CandidaciesModule {}
