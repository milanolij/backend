import { Brevet, BrevetStatus, BrevetType } from '@prisma/client';

const BASISREDDER_MAX_DIEPTE_M = 1.4;
const BASISREDDER_MAX_OPPERVLAKTE_M2 = 200;

export interface PoolAfmetingen {
  max_diepte_m: number | { toString(): string };
  oppervlakte_m2: number | { toString(): string };
}

export function suggestBrevetType(pool: PoolAfmetingen): BrevetType {
  const diepte = Number(pool.max_diepte_m);
  const oppervlakte = Number(pool.oppervlakte_m2);
  const basisredderVolstaat =
    diepte <= BASISREDDER_MAX_DIEPTE_M && oppervlakte <= BASISREDDER_MAX_OPPERVLAKTE_M2;

  return basisredderVolstaat ? BrevetType.basisredder : BrevetType.hoger_redder;
}

export function heeftGeldigBrevet(
  brevetten: Pick<Brevet, 'status' | 'type' | 'vervaldatum'>[],
  vereist: BrevetType,
  now: Date = new Date(),
): boolean {
  return brevetten.some(
    (brevet) =>
      brevet.status === BrevetStatus.geverifieerd &&
      brevet.vervaldatum.getTime() > now.getTime() &&
      (brevet.type === vereist || brevet.type === BrevetType.hoger_redder),
  );
}
