// backend/src/modules/users/users.module.ts
//
// v1.1 — 🆕 enregistre UsersTimezoneController (PATCH /users/me/timezone,
//   synchronisation silencieuse du fuseau horaire du membre pour les emails).
//
import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersController } from './users.controller';
import { UsersTimezoneController } from './users-timezone.controller';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module'; // 🔥 CORRECTION : .module au lieu de .service
import { UploadsModule } from '../uploads/uploads.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [
    PrismaModule, 
    AuditModule, 
    UploadsModule, 
    NotificationsModule
  ],
  controllers: [UsersController, UsersTimezoneController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}