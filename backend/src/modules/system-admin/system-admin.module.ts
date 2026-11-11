// backend/src/modules/system-admin/system-admin.module.ts
//
// v1.1 — 🆕 importe ContractsModule (contrat généré à la création d'une association).
//
import { Module } from '@nestjs/common';
import { SystemAdminController } from './system-admin.controller';
import { SystemAdminService } from './system-admin.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuthMailerService } from '../auth/auth.mailer.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { ContractsModule } from '../contracts/contracts.module';
import { VercelProvider } from '../../domain-provisioning/providers/vercel.provider';

@Module({
  imports: [
    PrismaModule,
    NotificationsModule,
    ContractsModule, // 🆕 contrat Grand Chef ⇄ association
  ],
  controllers: [SystemAdminController],
  providers: [
    SystemAdminService,
    VercelProvider,
    AuthMailerService,
  ],
  exports: [SystemAdminService],
})
export class SystemAdminModule {}