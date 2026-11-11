// backend/src/modules/users/dto/update-timezone.dto.ts
// v1.0 — 🆕 fuseau horaire IANA détecté par l'appareil du membre (ex. "Africa/Conakry").
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class UpdateTimezoneDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  timezone: string;
}
