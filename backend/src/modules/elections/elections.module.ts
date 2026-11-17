///////  backend/src/modules/elections/elections.module.ts
//
// v1.1 — (audit du scrutin) : ElectionEligibilityService (condition d'électeur) et ElectionsPvController
//   (procès-verbal PDF) déclarés ; ElectionsService est exporté pour le PV.
//
import { Module } from '@nestjs/common';
import { ElectionsController } from './elections.controller';
import { ElectionsPvController } from './elections-pv.controller';
import { ElectionsService } from './elections.service';
import { ElectionEligibilityService } from './election-eligibility.service';
import { PrismaModule } from '../../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [ElectionsController, ElectionsPvController],
  providers: [ElectionsService, ElectionEligibilityService],
  exports: [ElectionsService, ElectionEligibilityService],
})
export class ElectionsModule {}
