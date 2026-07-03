import { ArrayUnique, IsArray, IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Weekday } from '@prisma/client';

const MIN_ACTIESTRAAL_KM = 1;
const MAX_ACTIESTRAAL_KM = 100;

export class UpdateAvailabilityDto {
  @IsOptional()
  @IsInt()
  @Min(MIN_ACTIESTRAAL_KM)
  @Max(MAX_ACTIESTRAAL_KM)
  actiestraal_km?: number;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsEnum(Weekday, { each: true })
  beschikbare_dagen?: Weekday[];
}
