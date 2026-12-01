// backend/src/modules/emblem/emblem.dto.ts
//
// v1.0 — 🆕 NOUVEAU : saisie de l'emblème par le super admin (les règles fines sont dans emblem-policy.ts).
//
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { EMBLEM_MODES, MAX_COLORS, STRIPE_DIRECTIONS, type EmblemMode, type StripeDirection } from './emblem-policy';

export class SaveEmblemDto {
  @IsIn(EMBLEM_MODES)
  mode!: EmblemMode;

  @IsOptional()
  @IsString()
  @MaxLength(2)
  countryCode?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_COLORS)
  @IsString({ each: true })
  @MaxLength(7, { each: true })
  colors?: string[];

  @IsOptional()
  @IsIn(STRIPE_DIRECTIONS)
  direction?: StripeDirection;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  imageFileId?: string;
}
