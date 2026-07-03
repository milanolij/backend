import { IsIn } from 'class-validator';
import { BrevetStatus } from '@prisma/client';

const TOEGESTANE_STATUSSEN = [BrevetStatus.geverifieerd, BrevetStatus.afgekeurd] as const;

export class UpdateBrevetStatusDto {
  @IsIn(TOEGESTANE_STATUSSEN)
  status!: (typeof TOEGESTANE_STATUSSEN)[number];
}
