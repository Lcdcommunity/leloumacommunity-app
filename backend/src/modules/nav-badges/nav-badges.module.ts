// backend/src/modules/nav-badges/nav-badges.module.ts
// v1.0 — 🆕 NOUVEAU : compteurs des badges de navigation (module isolé, lecture seule, sans migration).
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { EventsModule } from '../events/events.module';
import { ElectionsModule } from '../elections/elections.module';
import { ProjectVotesModule } from '../project-votes/project-votes.module';
import { NavBadgesController } from './nav-badges.controller';
import { NavBadgesService } from './nav-badges.service';

@Module({
  imports: [PrismaModule, EventsModule, ElectionsModule, ProjectVotesModule],
  controllers: [NavBadgesController],
  providers: [NavBadgesService],
})
export class NavBadgesModule {}
