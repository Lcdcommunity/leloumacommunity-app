// backend/src/modules/form-lists/form-lists.dto.ts
//
// v1.0 — 🆕 NOUVEAU : validation des listes de formulaires (le ValidationPipe global refuse tout champ inconnu).
//
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { MAX_ITEMS, MAX_LABEL_LENGTH, MAX_VALUE_LENGTH } from './form-lists-policy';

export class FormListItemDto {
  @IsString()
  @MaxLength(MAX_VALUE_LENGTH)
  value!: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_VALUE_LENGTH)
  parent?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8)
  dial?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3)
  currency?: string;
}

export class SaveFormListDto {
  @IsArray()
  @ArrayMaxSize(MAX_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => FormListItemDto)
  items!: FormListItemDto[];

  /** null ou vide = libellé d'origine. */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_LABEL_LENGTH)
  label?: string | null;

  @IsBoolean()
  allowOther!: boolean;
}

export class ReplaceFormListValueDto {
  /** Valeur actuelle, EXACTEMENT telle qu'enregistrée (non rognée). */
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  from!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_VALUE_LENGTH)
  to!: string;

  /** Villages : commune de l'entrée renommée, quand deux villages portent le même nom. */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_VALUE_LENGTH)
  parent?: string;
}
