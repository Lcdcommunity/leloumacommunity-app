//////backend/src/modules/admin/dto/create-member.dto.ts
// 🔥 MODIFIÉ (12/2026) : e-mail facultatif (le téléphone peut servir d'identifiant).
import { IsEmail, IsNotEmpty, IsOptional, IsString, MinLength, ValidateIf } from 'class-validator';

export class CreateMemberDto {
  @IsNotEmpty()
  @IsString()
  firstName!: string;

  @IsNotEmpty()
  @IsString()
  lastName!: string;

  /** Facultatif si un numéro de téléphone avec indicatif est donné. */
  @IsOptional()
  @ValidateIf((o: { email?: string }) => !!o.email)
  @IsEmail({}, { message: 'Format d\'email invalide' })
  email?: string;

  // 🔥 NOUVEAU : Mot de passe manuel
  @IsNotEmpty()
  @IsString()
  @MinLength(6, { message: 'Le mot de passe doit faire au moins 6 caractères.' })
  password!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsString()
  postalCode?: string;

  @IsOptional()
  @IsString()
  addressLine1?: string;

  @IsOptional()
  @IsString()
  addressLine2?: string;

  @IsOptional()
  @IsString()
  originSubPrefecture?: string;

  @IsOptional()
  @IsString()
  originVillage?: string;

  @IsOptional()
  @IsString()
  professionalStatus?: string;

  @IsOptional()
  @IsString()
  function?: string;

  @IsOptional()
  @IsString()
  birthDate?: string;

  @IsOptional()
  @IsString()
  placeOfBirth?: string;

  @IsOptional()
  @IsString()
  birthCountry?: string;

  // Sélecteur d'antenne (admin multi-antennes) : optionnel — un admin sur une
  // seule antenne n'a pas besoin de le renseigner, le backend retombe alors
  // sur son antenne unique. Voir AdminService.resolveRequiredAntennaId.
  @IsOptional()
  @IsString()
  antennaId?: string;
}