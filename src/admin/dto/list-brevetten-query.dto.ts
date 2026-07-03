import { IsEnum, IsOptional } from 'class-validator';
import { BrevetStatus } from '@prisma/client';

export class ListBrevettenQueryDto {
  @IsOptional()
  @IsEnum(BrevetStatus)
  status?: BrevetStatus;
}
