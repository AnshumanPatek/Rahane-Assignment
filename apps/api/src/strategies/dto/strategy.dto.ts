import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsMongoId,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { LegDto } from '../../common/dto/leg.dto';

export class SaveStrategyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @IsMongoId({ message: 'chainId must be a chain id' })
  chainId!: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'A strategy needs at least 1 leg' })
  @ArrayMaxSize(4, { message: 'A strategy can have at most 4 legs' })
  @ValidateNested({ each: true })
  @Type(() => LegDto)
  legs!: LegDto[];
}
