//backend/src/modules/auth/dto/forgot-password.dto.ts
// v1.1 — 🆕 e-mail ou téléphone (le lien part toujours par e-mail, si le compte en a un).
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ForgotPasswordDto {
  @IsOptional()
  @IsString()
  @MaxLength(190)
  identifier?: string;

  @IsOptional()
  @IsString()
  @MaxLength(190)
  email?: string;
}
