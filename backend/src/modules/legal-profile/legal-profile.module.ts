// backend/src/modules/legal-profile/legal-profile.module.ts
//
// v1.0 — 🆕 NOUVEAU : module isolé « Mentions légales & confidentialité » (modèle unique + profil par
//   association + sections libres). À importer dans app.module.ts. Aucun autre module modifié.
//
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { AuditModule } from '../audit/audit.module';
import { LegalProfileService } from './legal-profile.service';
import { LegalPublicController, LegalSuperAdminController, LegalSystemAdminController } from './legal-profile.controller';

@Module({
  imports: [PrismaModule, AuditModule],
  controllers: [LegalPublicController, LegalSuperAdminController, LegalSystemAdminController],
  providers: [LegalProfileService],
  exports: [LegalProfileService],
})
export class LegalProfileModule {}
