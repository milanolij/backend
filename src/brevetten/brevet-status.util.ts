import { BrevetStatus } from '@prisma/client';

export type WeergaveStatus =
  'geldig' | 'bijna_verlopen' | 'verlopen' | 'in_behandeling' | 'afgekeurd';

const BIJNA_VERLOPEN_DAGEN = 60;
const MS_PER_DAG = 1000 * 60 * 60 * 24;

export function computeWeergaveStatus(
  status: BrevetStatus,
  vervaldatum: Date,
  now: Date = new Date(),
): WeergaveStatus {
  if (status === BrevetStatus.afgekeurd) {
    return 'afgekeurd';
  }
  if (status === BrevetStatus.in_behandeling) {
    return 'in_behandeling';
  }
  if (vervaldatum.getTime() <= now.getTime()) {
    return 'verlopen';
  }
  if (status === BrevetStatus.verlopen) {
    return 'verlopen';
  }

  const dagenTotVerval = (vervaldatum.getTime() - now.getTime()) / MS_PER_DAG;
  return dagenTotVerval <= BIJNA_VERLOPEN_DAGEN ? 'bijna_verlopen' : 'geldig';
}
