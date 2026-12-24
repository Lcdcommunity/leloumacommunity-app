// backend/src/modules/pending-accounts/pending-accounts.module.ts
// v1.0 — 🆕 NOUVEAU : rappel e-mail des comptes en attente de validation (module isolé, sans migration).
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { PendingAccountsController, PendingAccountsJobsController } from './pending-accounts.controller';
import { PendingAccountsMailerService } from './pending-accounts-mailer.service';
import { PendingAccountsService } from './pending-accounts.service';

@Module({
  imports: [PrismaModule],
  controllers: [PendingAccountsController, PendingAccountsJobsController],
  providers: [PendingAccountsService, PendingAccountsMailerService],
})
export class PendingAccountsModule {}
