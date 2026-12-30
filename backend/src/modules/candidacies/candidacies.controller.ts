// backend/src/modules/candidacies/candidacies.controller.ts
//
// v1.0 — 🆕 Routes des candidatures : membre (/candidacies), super admin (/super-admin/candidacies),
//   annonce d'accueil (/election-announcement, tout compte connecté).
//
import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { IsBoolean, IsDateString, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { CandidaciesService } from './candidacies.service';

export class ApplyDto {
  @IsString()
  @IsNotEmpty({ message: 'Choisissez un poste.' })
  positionId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'La motivation est limitée à 1000 caractères.' })
  motivation?: string;
}

export class SetOpenDto {
  @IsBoolean()
  open!: boolean;

  @IsOptional()
  @IsDateString({}, { message: 'La date limite est invalide.' })
  endsAt?: string;
}

export class RejectDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class AnnounceDto {
  @IsOptional()
  @IsObject()
  tieBreaks?: Record<string, string>;
}

@Controller()
@UseGuards(JwtAuthGuard)
export class MemberCandidaciesController {
  constructor(private readonly service: CandidaciesService) {}

  @Get('candidacies/open')
  open(@CurrentUser() user: AuthUser) {
    return this.service.openForMember(user);
  }

  @Get('candidacies/candidates')
  candidates(@CurrentUser() user: AuthUser) {
    return this.service.publicCandidates(user);
  }

  @Post('candidacies')
  apply(@CurrentUser() user: AuthUser, @Body() body: ApplyDto) {
    return this.service.apply(user, body.positionId, body.motivation);
  }

  @Delete('candidacies/:id')
  withdraw(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.withdraw(user, id);
  }

  @Get('election-announcement')
  async announcement(@CurrentUser() user: AuthUser) {
    return { announcement: await this.service.currentAnnouncement(user) };
  }
}

@Controller('super-admin/candidacies')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
export class SuperAdminCandidaciesController {
  constructor(private readonly service: CandidaciesService) {}

  @Get('election/:electionId')
  list(@CurrentUser() user: AuthUser, @Param('electionId') electionId: string) {
    return this.service.listForAdmin(user, electionId);
  }

  @Put('election/:electionId')
  setOpen(@CurrentUser() user: AuthUser, @Param('electionId') electionId: string, @Body() body: SetOpenDto) {
    return this.service.setOpen(user, electionId, body.open, body.endsAt);
  }

  @Get('election/:electionId/electoral-list')
  electoralList(@CurrentUser() user: AuthUser, @Param('electionId') electionId: string) {
    return this.service.electoralList(user, electionId);
  }

  @Get('election/:electionId/announcement')
  preview(@CurrentUser() user: AuthUser, @Param('electionId') electionId: string) {
    return this.service.announcementPreview(user, electionId);
  }

  @Post('election/:electionId/announcement')
  announce(@CurrentUser() user: AuthUser, @Param('electionId') electionId: string, @Body() body: AnnounceDto) {
    return this.service.announce(user, electionId, body.tieBreaks);
  }

  @Post(':id/approve')
  approve(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.approve(user, id);
  }

  @Post(':id/reject')
  reject(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: RejectDto) {
    return this.service.reject(user, id, body.reason);
  }
}
