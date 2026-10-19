//backend/src/modules/notifications/dto/dispatch-notification.dto.ts
//
// v1.0 — 🔥 NOUVEAU (sécurité) : DTO de POST /notifications/dispatch. Le corps
//   de cette route était typé « en ligne » (donc jamais validé par le
//   ValidationPipe) : titre/message sans limite de taille, `channels` pouvant
//   être absent (TypeError → 500), `targetIds` sans plafond. Fichier isolé.
//
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class DispatchChannelsDto {
  @IsBoolean()
  inApp: boolean;

  @IsBoolean()
  push: boolean;

  @IsBoolean()
  email: boolean;

  @IsBoolean()
  sms: boolean;
}

export class DispatchNotificationDto {
  @IsIn(['ALL', 'ANTENNA', 'MEMBER'])
  targetType: 'ALL' | 'ANTENNA' | 'MEMBER';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  targetId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500, { message: 'Maximum 500 destinataires par envoi.' })
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  targetIds?: string[];

  @IsDefined({ message: 'Les canaux (channels) sont requis.' })
  @IsObject()
  @ValidateNested()
  @Type(() => DispatchChannelsDto)
  channels: DispatchChannelsDto;

  @IsString()
  @IsNotEmpty({ message: 'Le titre est requis.' })
  @MaxLength(120, { message: 'Titre trop long (120 caractères maximum).' })
  title: string;

  @IsString()
  @IsNotEmpty({ message: 'Le message est requis.' })
  @MaxLength(2000, { message: 'Message trop long (2000 caractères maximum).' })
  message: string;
}
