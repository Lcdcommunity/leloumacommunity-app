// backend/src/modules/accounts/accounts.module.ts
//
// v1.1 — 🆕 Numéros de téléphone (indicatif, doublons).
//
// v1.0 — 🆕 Comptes : réinitialisation par un administrateur. Module isolé.
//
import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuthModule } from '../auth/auth.module';
import { AccountsController } from './accounts.controller';
import { AccountResetService } from './account-reset.service';
import { PhonesController } from './phones.controller';
import { PhonesService } from './phones.service';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [NotificationsModule, AuthModule, AuditModule],
  controllers: [AccountsController, PhonesController],
  providers: [AccountResetService, PhonesService],
})
export class AccountsModule {}
