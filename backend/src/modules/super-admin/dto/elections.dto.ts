/////// backend/src/modules/super-admin/dto/elections.dto.ts
//
// v1.1 — (audit du scrutin) : règles du scrutin (vote blanc, quorum, retard de cotisation toléré) à la
//   création et via UpdateElectionRulesDto (PATCH /super-admin/elections/:id/rules, brouillon uniquement).
//
import { IsString, IsOptional, IsEnum, IsNumber, IsNotEmpty, IsDateString, IsBoolean, IsInt, Min, Max } from 'class-validator';
import { ElectionStatus } from '@prisma/client';

export class CreateElectionDto {
  @IsString({ message: "Le titre est invalide." })
  @IsNotEmpty({ message: "Le titre est requis." })
  title!: string;

  @IsOptional()
  @IsString({ message: "La description est invalide." })
  description?: string;

  @IsOptional()
  @IsDateString({}, { message: "La date de début est invalide." })
  startsAt?: string;

  @IsOptional()
  @IsDateString({}, { message: "La date de fin est invalide." })
  endsAt?: string;

  @IsOptional()
  @IsBoolean({ message: "L'option vote blanc est invalide." })
  blankVoteEnabled?: boolean;

  @IsOptional()
  @IsInt({ message: 'Le quorum doit être un entier.' })
  @Min(0) @Max(100)
  quorumPercent?: number | null;

  @IsOptional()
  @IsInt({ message: 'Le retard toléré doit être un entier (mois).' })
  @Min(0) @Max(60)
  maxLateMonths?: number | null;
}

export class UpdateElectionRulesDto {
  @IsOptional()
  @IsBoolean({ message: "L'option vote blanc est invalide." })
  blankVoteEnabled?: boolean;

  /** 0 ou null = pas de quorum. */
  @IsOptional()
  @IsInt({ message: 'Le quorum doit être un entier.' })
  @Min(0) @Max(100)
  quorumPercent?: number | null;

  /** null = aucune condition ; 0 = à jour de cotisation ; n = retard toléré en mois. */
  @IsOptional()
  @IsInt({ message: 'Le retard toléré doit être un entier (mois).' })
  @Min(0) @Max(60)
  maxLateMonths?: number | null;
}

export class UpdateElectionStatusDto {
  @IsEnum(ElectionStatus, { message: "Statut d'élection invalide." })
  @IsNotEmpty({ message: "Le statut est requis." })
  status!: ElectionStatus;
}

export class AddElectionPositionDto {
  @IsString({ message: "Le titre du poste est invalide." })
  @IsNotEmpty({ message: "Le titre du poste est requis." })
  title!: string;

  @IsNumber({}, { message: "L'ordre doit être un nombre." })
  order!: number;
}

// ⚡ NOUVEAU : DTO pour modifier un poste
export class UpdateElectionPositionDto {
  @IsString({ message: "Le titre du poste est invalide." })
  @IsNotEmpty({ message: "Le titre du poste est requis." })
  title!: string;
}

export class AddElectionCandidateDto {
  @IsString({ message: "L'identifiant de l'utilisateur est invalide." })
  @IsNotEmpty({ message: "Le candidat est requis." })
  userId!: string;

  @IsOptional()
  @IsString({ message: "La biographie est invalide." })
  bio?: string;
}