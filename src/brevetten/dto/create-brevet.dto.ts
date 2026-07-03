import { IsDateString, IsEnum } from 'class-validator';
import { BrevetType } from '@prisma/client';

export class CreateBrevetDto {
  @IsEnum(BrevetType)
  type!: BrevetType;

  @IsDateString()
  vervaldatum!: string;
}
