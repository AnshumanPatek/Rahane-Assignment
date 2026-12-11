import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { LegDto } from '../../common/dto/leg.dto';

export class AnalyzeDto {
  @IsMongoId({ message: 'chainId must be a chain id' })
  chainId!: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'A strategy needs at least 1 leg' })
  @ArrayMaxSize(4, { message: 'A strategy can have at most 4 legs' })
  @ValidateNested({ each: true })
  @Type(() => LegDto)
  legs!: LegDto[];

  /** What-if slider: IV points added to every leg for the "today" curve. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-20)
  @Max(20)
  ivShiftPoints?: number;

  /** What-if slider: calendar days to move forward for the "today" curve. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(366)
  daysForward?: number;

  /** Save the result in MongoDB (default true). The slider sends false. */
  @IsOptional()
  @IsBoolean()
  persist?: boolean;

  /** Optional link back to a saved strategy, and its name for display. */
  @IsOptional()
  @IsUUID()
  strategyId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  strategyName?: string;
}
