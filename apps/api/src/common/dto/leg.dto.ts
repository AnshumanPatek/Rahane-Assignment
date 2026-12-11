import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsPositive, Max } from 'class-validator';
import type { OptionType, Side } from '../../engine';

/**
 * A leg as the client sends it. There is deliberately no premium field: the server
 * always prices legs from the uploaded chain's LTP, so a client cannot submit made-up prices.
 */
export class LegDto {
  @IsIn(['BUY', 'SELL'])
  side!: Side;

  @IsIn(['CE', 'PE'])
  type!: OptionType;

  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  strike!: number;

  @Type(() => Number)
  @IsInt({ message: 'lots must be a whole number' })
  @IsPositive()
  @Max(1000)
  lots!: number;
}
