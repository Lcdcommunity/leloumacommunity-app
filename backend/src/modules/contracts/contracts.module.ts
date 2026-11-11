// backend/src/modules/contracts/contracts.module.ts
//
// v1.0 — 🆕 NOUVEAU : module des contrats Grand Chef ⇄ association.
//   Exporte ContractsService (utilisé par SystemAdminModule à la création d'une association).
//
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ContractsService } from './contracts.service';
import { ContractMailerService } from './contract-mailer.service';
import { PublicContractsController, SystemAdminContractsController } from './contracts.controller';

@Module({
  imports: [PrismaModule, NotificationsModule],
  controllers: [PublicContractsController, SystemAdminContractsController],
  providers: [ContractsService, ContractMailerService],
  exports: [ContractsService],
})
export class ContractsModule {}
