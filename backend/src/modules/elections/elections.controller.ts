//backend/src/modules/elections/elections.controller.ts
//
// v1.3 — 🔥 VOTE BLANC : le corps du vote accepte `blank: true` (sans candidat) ; la réponse indique `blank`.
//
// v1.2 — 🔥 CORRIGÉ (audit du scrutin) : getActiveElection reçoit l'identifiant de l'appelant (postes déjà
//   votés) ; nouvelle route GET /elections/closed (scrutins clôturés consultables par les membres).
//
// v1.1 — 🔥 CORRIGÉ (confidentialité) : le rôle de l'appelant est transmis à
//   getLiveResults() pour ne renvoyer l'e-mail / la sous-préfecture des
//   candidats qu'aux administrateurs (cf. elections.service.ts v1.1).
//
// v+ — les scrutins clôturés indiquent si leurs résultats sont encore masqués au lecteur.
import { Controller, Get, Post, Body, Param, UseGuards, BadRequestException } from '@nestjs/common';
import { ElectionsService } from './elections.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { IsString, IsNotEmpty, IsOptional, IsBoolean } from 'class-validator';

// DTO Strict pour le vote
export class CastVoteDto {
  @IsString({ message: "Le poste visé est invalide." })
  @IsNotEmpty({ message: "L'identifiant du poste est requis." })
  positionId!: string;

  // Requis sauf vote blanc.
  @IsOptional()
  @IsString({ message: "Le candidat sélectionné est invalide." })
  candidateId?: string;

  @IsOptional()
  @IsBoolean({ message: "Le champ « vote blanc » est invalide." })
  blank?: boolean;
}

@Controller('elections')
@UseGuards(JwtAuthGuard)
export class ElectionsController {
  constructor(private readonly service: ElectionsService) {}

  @Get('active')
  getActiveElection(@CurrentUser() user: AuthUser) {
    return this.service.getActiveElection(user.associationId, user.id);
  }

  @Get('closed')
  listClosedElections(@CurrentUser() user: AuthUser) {
    return this.service.listClosedElections(user.associationId, undefined, user.role);
  }

  @Post('vote')
  castVote(
    @CurrentUser() user: AuthUser,
    @Body() body: CastVoteDto
  ) {
    const isBlank = body.blank === true;
    if (!isBlank && !body.candidateId) {
      throw new BadRequestException("L'identifiant du candidat est requis.");
    }
    // ⚡ On passe bien user.role au service pour appliquer le devoir de réserve
    return this.service.castVote(
      user.id,
      user.associationId,
      body.positionId,
      isBlank ? null : (body.candidateId as string),
      user.role,
    );
  }

  @Get(':id/live-results')
  getLiveResults(
    @CurrentUser() user: AuthUser,
    @Param('id') electionId: string
  ) {
    return this.service.getLiveResults(electionId, user.associationId, user.role);
  }
}