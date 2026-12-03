// backend/src/modules/profile-completion/profile-completion.module.ts
//
// v1.0 — 🆕 NOUVEAU : module isolé de l'invitation à compléter le profil (alerte du tableau de bord + rappel e-mail
//   tous les 3 jours). Aucun module existant n'est modifié, aucune migration (prod).
//
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import {
  ProfileCompletionAdminController,
  ProfileCompletionJobsController,
  ProfileCompletionMemberController,
} from './profile-completion.controller';
import { ProfileCompletionService } from './profile-completion.service';
import { ProfileRemindersMailerService } from './profile-reminders-mailer.service';

@Module({
  imports: [PrismaModule],
  controllers: [ProfileCompletionMemberController, ProfileCompletionAdminController, ProfileCompletionJobsController],
  providers: [ProfileCompletionService, ProfileRemindersMailerService],
})
export class ProfileCompletionModule {}
