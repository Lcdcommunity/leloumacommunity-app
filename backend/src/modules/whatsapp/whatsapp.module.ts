// backend/src/modules/whatsapp/whatsapp.module.ts
//
// v1.0 — 🆕 WhatsApp : mot de passe oublié et vérification du numéro. Module isolé.
//
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../../prisma/prisma.module';
import { WhatsappController } from './whatsapp.controller';
import { WhatsappService } from './whatsapp.service';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [WhatsappController],
  providers: [WhatsappService],
})
export class WhatsappModule {}
