//src/modules/auth/dto/login.dto.ts
// v1.1 — 🆕 `identifier` : e-mail OU numéro de téléphone. `email` reste accepté (anciens écrans en cache).
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class LoginDto {
  @IsOptional()
  @IsString()
  @MaxLength(190)
  identifier?: string;

  @IsOptional()
  @IsString()
  @MaxLength(190)
  email?: string;

  @IsString()
  @IsNotEmpty({ message: 'Le mot de passe est requis' })
  password: string;
}
