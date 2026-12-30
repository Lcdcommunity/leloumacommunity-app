// backend/src/modules/auth/dto/first-password.dto.ts
// v1.0 — 🆕 remplacement obligatoire d'un mot de passe provisoire.
// v1.0 — 🆕 Remplacement du mot de passe provisoire donné par un administrateur.
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class FirstPasswordDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(190)
  identifier!: string;

  @IsString()
  @IsNotEmpty()
  temporaryPassword!: string;

  @IsString()
  @MinLength(8, { message: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' })
  @MaxLength(100)
  newPassword!: string;
}
