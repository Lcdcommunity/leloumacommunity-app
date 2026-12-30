// backend/src/modules/users/dto/update-me.dto.ts
// 🔥 MODIFIÉ (12/2026) : un compte sans e-mail peut en ajouter un.
//
// v+ — 🔥 AJOUT : `originVillage` (village d'origine) accepté sur PATCH /users/me.
//
import { IsDateString, IsEmail, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

export class UpdateMeDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  /** 🆕 Uniquement pour AJOUTER un e-mail à un compte qui n'en a pas. */
  @IsOptional()
  @ValidateIf((o: { email?: string }) => !!o.email)
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsDateString({}, { message: 'La date de naissance doit être une date valide au format YYYY-MM-DD' })
  birthDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  placeOfBirth?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  countryOfBirth?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  originSubPrefecture?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  originVillage?: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  addressLine1?: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  addressLine2?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  function?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  professionalStatus?: string;

  // ✅ AJOUT POUR LA FONCTION OFFICIELLE (Super Admin)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  associationTitle?: string;
}