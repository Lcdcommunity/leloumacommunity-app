// backend/src/modules/accounts/accounts.module.ts
//
// v1.0 — 🆕 Comptes : réinitialisation par un administrateur. Module isolé.
//
import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuthModule } from '../auth/auth.module';
import { AccountsController } from './accounts.controller';
import { AccountResetService } from './account-reset.service';

@Module({
  imports: [NotificationsModule, AuthModule],
  controllers: [AccountsController],
  providers: [AccountResetService],
})
export class AccountsModule {}
