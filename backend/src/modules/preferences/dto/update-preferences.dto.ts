//backend/src/modules/preferences/dto/update-preferences.dto.ts
//
// v1.1 — 🌍 LANGUES : l'application gère désormais fr · en · pt · ff. L'espagnol
//   et l'arabe sont retirés, mais un ancien client encore en cache qui enverrait
//   « es » ou « ar » n'est pas rejeté (400) : la valeur est ramenée à « fr ».
import { IsBoolean, IsOptional, IsString, IsIn } from 'class-validator';
import { Transform } from 'class-transformer';

export class UpdatePreferencesDto {
  @IsOptional()
  @IsBoolean()
  emailNotifications?: boolean;

  @IsOptional()
  @IsBoolean()
  smsNotifications?: boolean;

  @IsOptional()
  @IsBoolean()
  pushNotifications?: boolean;

  @IsOptional()
  @IsString()
  @Transform(({ value }) => (value === 'es' || value === 'ar' ? 'fr' : value))
  @IsIn(['fr', 'en', 'pt', 'ff'])
  language?: string;

  @IsOptional()
  @IsString()
  @IsIn(['light', 'dark', 'system'])
  theme?: string;
}