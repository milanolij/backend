import { IsDateString, IsEnum, IsInt, IsNumber, IsOptional, Min } from 'class-validator';
import { BrevetType, CallOutReason } from '@prisma/client';

export class CreateCallOutDto {
  @IsEnum(CallOutReason)
  reden!: CallOutReason;

  @IsInt()
  @Min(1)
  aantal_redders_nodig!: number;

  @IsOptional()
  @IsEnum(BrevetType)
  vereist_brevet_type?: BrevetType;

  @IsDateString()
  start_tijd!: string;

  @IsDateString()
  eind_tijd!: string;

  @IsNumber()
  @Min(0)
  vergoeding!: number;
}
