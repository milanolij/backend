import { Injectable } from '@nestjs/common';
import { BrevetType, LifeguardProfile, Brevet } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { haversineDistanceKm } from './util/haversine.util';
import { heeftGeldigBrevet } from './util/brevet-vereiste.util';
import { weekdayFromDate } from './util/weekday.util';

export type EligibleLifeguard = LifeguardProfile & { brevetten: Brevet[] };

export interface CallOutVoorMatching {
  start_tijd: Date;
  vereist_brevet_type: BrevetType;
}

export interface PoolLocatie {
  latitude: number;
  longitude: number;
}

@Injectable()
export class MatchingService {
  constructor(private readonly prisma: PrismaService) {}

  async findEligibleLifeguards(
    callOut: CallOutVoorMatching,
    pool: PoolLocatie,
  ): Promise<EligibleLifeguard[]> {
    const weekday = weekdayFromDate(callOut.start_tijd);

    const candidates = await this.prisma.lifeguardProfile.findMany({
      where: { beschikbare_dagen: { has: weekday } },
      include: { brevetten: true },
    });

    return candidates.filter(
      (candidate) =>
        heeftGeldigBrevet(candidate.brevetten, callOut.vereist_brevet_type) &&
        haversineDistanceKm(
          candidate.latitude,
          candidate.longitude,
          pool.latitude,
          pool.longitude,
        ) <= candidate.actiestraal_km,
    );
  }
}
