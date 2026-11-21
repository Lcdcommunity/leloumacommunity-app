// backend/src/modules/public-showcase/showcase.module.ts
//
// v1.0 — 🆕 NOUVEAU : module isolé « vitrine publique des projets ». À importer dans app.module.ts.
//
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { PublicProjectsController, ShowcaseAdminController } from './showcase.controller';
import { ShowcaseService } from './showcase.service';

@Module({
  imports: [PrismaModule],
  controllers: [PublicProjectsController, ShowcaseAdminController],
  providers: [ShowcaseService],
})
export class ShowcaseModule {}
