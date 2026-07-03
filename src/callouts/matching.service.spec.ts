import { BrevetStatus, BrevetType, Weekday } from '@prisma/client';
import { MatchingService } from './matching.service';
import { PrismaService } from '../prisma/prisma.service';

describe('MatchingService', () => {
  let service: MatchingService;
  let prisma: { lifeguardProfile: { findMany: jest.Mock } };

  // 2026-07-06 is a Monday (UTC)
  const callOut = {
    start_tijd: new Date('2026-07-06T10:00:00Z'),
    vereist_brevet_type: BrevetType.basisredder,
  };
  const pool = { latitude: 51.0538, longitude: 3.725 }; // Gent

  const geverifieerdBasisredder = {
    status: BrevetStatus.geverifieerd,
    type: BrevetType.basisredder,
    vervaldatum: new Date('2030-01-01'),
  };

  beforeEach(() => {
    prisma = { lifeguardProfile: { findMany: jest.fn() } };
    service = new MatchingService(prisma as unknown as PrismaService);
  });

  it('queries only lifeguards available on the callout weekday', async () => {
    prisma.lifeguardProfile.findMany.mockResolvedValue([]);

    await service.findEligibleLifeguards(callOut, pool);

    expect(prisma.lifeguardProfile.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { beschikbare_dagen: { has: Weekday.ma } } }),
    );
  });

  it('includes a lifeguard who is nearby, available, and has a valid matching brevet', async () => {
    prisma.lifeguardProfile.findMany.mockResolvedValue([
      {
        id: 'lg-1',
        latitude: 51.06, // very close to Gent
        longitude: 3.73,
        actiestraal_km: 10,
        brevetten: [geverifieerdBasisredder],
      },
    ]);

    const result = await service.findEligibleLifeguards(callOut, pool);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('lg-1');
  });

  it('excludes a lifeguard who is outside their own action radius', async () => {
    prisma.lifeguardProfile.findMany.mockResolvedValue([
      {
        id: 'lg-far',
        latitude: 50.8503, // Brussel, ~50km from Gent
        longitude: 4.3517,
        actiestraal_km: 5,
        brevetten: [geverifieerdBasisredder],
      },
    ]);

    const result = await service.findEligibleLifeguards(callOut, pool);

    expect(result).toHaveLength(0);
  });

  it('includes a distant lifeguard whose own radius is large enough', async () => {
    prisma.lifeguardProfile.findMany.mockResolvedValue([
      {
        id: 'lg-far-but-willing',
        latitude: 50.8503,
        longitude: 4.3517,
        actiestraal_km: 100,
        brevetten: [geverifieerdBasisredder],
      },
    ]);

    const result = await service.findEligibleLifeguards(callOut, pool);

    expect(result).toHaveLength(1);
  });

  it('excludes a lifeguard without a valid matching brevet', async () => {
    prisma.lifeguardProfile.findMany.mockResolvedValue([
      {
        id: 'lg-no-brevet',
        latitude: 51.06,
        longitude: 3.73,
        actiestraal_km: 10,
        brevetten: [],
      },
    ]);

    const result = await service.findEligibleLifeguards(callOut, pool);

    expect(result).toHaveLength(0);
  });
});
