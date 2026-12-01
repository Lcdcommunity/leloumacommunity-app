// backend/src/modules/emblem/emblem.module.ts
//
// v1.0 — 🆕 NOUVEAU : module isolé « emblème par association ». Importé dans app.module.ts.
//
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { EmblemController, SuperAdminEmblemController } from './emblem.controller';
import { EmblemService } from './emblem.service';

@Module({
  imports: [PrismaModule],
  controllers: [EmblemController, SuperAdminEmblemController],
  providers: [EmblemService],
})
export class EmblemModule {}
