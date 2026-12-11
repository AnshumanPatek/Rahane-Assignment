import { Type } from 'class-transformer';
import { IsISO8601, IsInt, IsNumber, IsPositive, Matches, Max } from 'class-validator';

/** Form fields sent with the CSV file (multipart/form-data, so they arrive as strings). */
export class UploadChainDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Spot must be a number with at most 2 decimals' })
  @IsPositive()
  spot!: number;

  @Type(() => Number)
  @IsInt({ message: 'Lot size must be a whole number' })
  @IsPositive()
  @Max(100_000)
  lotSize!: number;

  /** ISO 8601 with an explicit offset, e.g. 2026-12-11T10:30:00+05:30. */
  @IsISO8601({ strict: true }, { message: 'Snapshot time must be an ISO 8601 date-time' })
  @Matches(/(Z|[+-]\d{2}:\d{2})$/, { message: 'Snapshot time must include a time zone offset' })
  snapshotTime!: string;
}
