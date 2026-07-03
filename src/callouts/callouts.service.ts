import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CallOut, CallOutStatus, Pool, ResponseStatus, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MatchingService } from './matching.service';
import { NotificationService } from '../notifications/notification.service';
import { CreateCallOutDto } from './dto/create-callout.dto';
import { suggestBrevetType } from './util/brevet-vereiste.util';
import { haversineDistanceKm } from './util/haversine.util';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';

export interface CreateCallOutResult extends CallOut {
  redders_uitgenodigd: number;
}

export interface OpenCallOutForLifeguard {
  id: string;
  zwembad: string;
  afstand_km: number;
  start_tijd: Date;
  eind_tijd: Date;
  reden: CallOut['reden'];
  vereist_brevet_type: CallOut['vereist_brevet_type'];
}

export interface CallOutConfirmation {
  id: string;
  zwembad: string;
  adres: string;
  contactpersoon: string;
  telefoon: string;
  vergoeding: CallOut['vergoeding'];
  start_tijd: Date;
  eind_tijd: Date;
  reden: CallOut['reden'];
  status: CallOutStatus;
}

export interface CallOutPoolView {
  id: string;
  reden: CallOut['reden'];
  start_tijd: Date;
  eind_tijd: Date;
  vergoeding: CallOut['vergoeding'];
  status: CallOutStatus;
  redder: { naam: string; telefoon: string } | null;
}

@Injectable()
export class CallOutsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly matchingService: MatchingService,
    private readonly notificationService: NotificationService,
  ) {}

  async create(poolUserId: string, dto: CreateCallOutDto): Promise<CreateCallOutResult> {
    const pool = await this.prisma.pool.findUnique({ where: { user_id: poolUserId } });
    if (!pool) {
      throw new NotFoundException('Zwembadprofiel niet gevonden');
    }

    const startTijd = new Date(dto.start_tijd);
    const eindTijd = new Date(dto.eind_tijd);
    if (eindTijd.getTime() <= startTijd.getTime()) {
      throw new BadRequestException('Eindtijd moet na de starttijd liggen');
    }

    const vereistBrevetType = dto.vereist_brevet_type ?? suggestBrevetType(pool);

    const callOut = await this.prisma.callOut.create({
      data: {
        pool_id: pool.id,
        reden: dto.reden,
        aantal_redders_nodig: dto.aantal_redders_nodig,
        vereist_brevet_type: vereistBrevetType,
        start_tijd: startTijd,
        eind_tijd: eindTijd,
        vergoeding: dto.vergoeding,
        status: CallOutStatus.open,
      },
    });

    const eligibleLifeguards = await this.matchingService.findEligibleLifeguards(callOut, pool);

    if (eligibleLifeguards.length > 0) {
      await this.prisma.callOutResponse.createMany({
        data: eligibleLifeguards.map((lifeguard) => ({
          callout_id: callOut.id,
          lifeguard_id: lifeguard.id,
          status: ResponseStatus.uitgenodigd,
        })),
      });

      await Promise.allSettled(
        eligibleLifeguards.map((lifeguard) =>
          this.notificationService.notify(
            lifeguard.user_id,
            'Nieuwe oproep in de buurt',
            `${pool.naam} zoekt een redder — ${dto.reden}`,
          ),
        ),
      );
    }

    return { ...callOut, redders_uitgenodigd: eligibleLifeguards.length };
  }

  async listForLifeguard(userId: string): Promise<OpenCallOutForLifeguard[]> {
    const lifeguardProfile = await this.prisma.lifeguardProfile.findUnique({
      where: { user_id: userId },
    });
    if (!lifeguardProfile) {
      throw new NotFoundException('Reddersprofiel niet gevonden');
    }

    const invites = await this.prisma.callOutResponse.findMany({
      where: {
        lifeguard_id: lifeguardProfile.id,
        status: ResponseStatus.uitgenodigd,
        callout: { status: CallOutStatus.open },
      },
      include: { callout: { include: { pool: true } } },
    });

    return invites
      .map((invite) => ({
        id: invite.callout.id,
        zwembad: invite.callout.pool.naam,
        afstand_km:
          Math.round(
            haversineDistanceKm(
              lifeguardProfile.latitude,
              lifeguardProfile.longitude,
              invite.callout.pool.latitude,
              invite.callout.pool.longitude,
            ) * 10,
          ) / 10,
        start_tijd: invite.callout.start_tijd,
        eind_tijd: invite.callout.eind_tijd,
        reden: invite.callout.reden,
        vereist_brevet_type: invite.callout.vereist_brevet_type,
      }))
      .sort((a, b) => a.afstand_km - b.afstand_km);
  }

  async accept(calloutId: string, userId: string): Promise<CallOut> {
    const lifeguardProfile = await this.prisma.lifeguardProfile.findUnique({
      where: { user_id: userId },
    });
    if (!lifeguardProfile) {
      throw new NotFoundException('Reddersprofiel niet gevonden');
    }

    const invite = await this.prisma.callOutResponse.findFirst({
      where: { callout_id: calloutId, lifeguard_id: lifeguardProfile.id },
    });
    if (!invite) {
      throw new NotFoundException('Je bent niet uitgenodigd voor deze oproep');
    }
    if (invite.status !== ResponseStatus.uitgenodigd) {
      throw new ConflictException('Je hebt al gereageerd op deze oproep');
    }

    // Atomic conditional update: only succeeds if the callout is still open,
    // guaranteeing exactly one winner when multiple lifeguards accept at once.
    const claim = await this.prisma.callOut.updateMany({
      where: { id: calloutId, status: CallOutStatus.open },
      data: { status: CallOutStatus.bevestigd },
    });
    if (claim.count === 0) {
      throw new ConflictException('Deze shift is al ingevuld door een andere redder');
    }

    await this.prisma.callOutResponse.update({
      where: { id: invite.id },
      data: { status: ResponseStatus.geaccepteerd, gereageerd_op: new Date() },
    });

    const callOut = await this.prisma.callOut.findUniqueOrThrow({
      where: { id: calloutId },
      include: { pool: true },
    });
    const lifeguard = await this.prisma.lifeguardProfile.findUniqueOrThrow({
      where: { id: lifeguardProfile.id },
      include: { user: true },
    });

    await this.notificationService.notify(
      callOut.pool.user_id,
      'Oproep geaccepteerd',
      `${lifeguard.user.naam} (${lifeguard.user.telefoon}) heeft je oproep geaccepteerd`,
    );

    const otherInvites = await this.prisma.callOutResponse.findMany({
      where: {
        callout_id: calloutId,
        status: ResponseStatus.uitgenodigd,
        id: { not: invite.id },
      },
      include: { lifeguard: true },
    });
    await Promise.allSettled(
      otherInvites.map((other) =>
        this.notificationService.notify(
          other.lifeguard.user_id,
          'Shift ingevuld',
          'Deze oproep is intussen ingevuld door een andere redder',
        ),
      ),
    );

    return callOut;
  }

  async decline(calloutId: string, userId: string): Promise<void> {
    const lifeguardProfile = await this.prisma.lifeguardProfile.findUnique({
      where: { user_id: userId },
    });
    if (!lifeguardProfile) {
      throw new NotFoundException('Reddersprofiel niet gevonden');
    }

    const invite = await this.prisma.callOutResponse.findFirst({
      where: { callout_id: calloutId, lifeguard_id: lifeguardProfile.id },
    });
    if (!invite) {
      throw new NotFoundException('Je bent niet uitgenodigd voor deze oproep');
    }
    if (invite.status !== ResponseStatus.uitgenodigd) {
      throw new ConflictException('Je hebt al gereageerd op deze oproep');
    }

    await this.prisma.callOutResponse.update({
      where: { id: invite.id },
      data: { status: ResponseStatus.geweigerd, gereageerd_op: new Date() },
    });
  }

  async getConfirmation(
    calloutId: string,
    user: AuthenticatedUser,
  ): Promise<CallOutConfirmation | CallOutPoolView> {
    if (user.role === Role.pool) {
      return this.getPoolView(calloutId, user.id);
    }
    return this.getLifeguardConfirmation(calloutId, user.id);
  }

  private async getLifeguardConfirmation(
    calloutId: string,
    userId: string,
  ): Promise<CallOutConfirmation> {
    const lifeguardProfile = await this.prisma.lifeguardProfile.findUnique({
      where: { user_id: userId },
    });
    if (!lifeguardProfile) {
      throw new NotFoundException('Reddersprofiel niet gevonden');
    }

    const invite = await this.prisma.callOutResponse.findFirst({
      where: { callout_id: calloutId, lifeguard_id: lifeguardProfile.id },
    });
    if (!invite) {
      throw new NotFoundException('Oproep niet gevonden');
    }
    if (invite.status !== ResponseStatus.geaccepteerd) {
      throw new ForbiddenException('Je hebt deze oproep niet geaccepteerd');
    }

    const callOut = await this.prisma.callOut.findUniqueOrThrow({
      where: { id: calloutId },
      include: { pool: { include: { user: true } } },
    });

    return {
      id: callOut.id,
      zwembad: callOut.pool.naam,
      adres: callOut.pool.adres,
      contactpersoon: callOut.pool.user.naam,
      telefoon: callOut.pool.user.telefoon,
      vergoeding: callOut.vergoeding,
      start_tijd: callOut.start_tijd,
      eind_tijd: callOut.eind_tijd,
      reden: callOut.reden,
      status: callOut.status,
    };
  }

  private async getPoolView(calloutId: string, poolUserId: string): Promise<CallOutPoolView> {
    const callOut = await this.prisma.callOut.findUnique({
      where: { id: calloutId },
      include: { pool: true },
    });
    if (!callOut || callOut.pool.user_id !== poolUserId) {
      throw new NotFoundException('Oproep niet gevonden');
    }

    let redder: { naam: string; telefoon: string } | null = null;
    if (callOut.status === CallOutStatus.bevestigd) {
      const accepted = await this.prisma.callOutResponse.findFirst({
        where: { callout_id: calloutId, status: ResponseStatus.geaccepteerd },
        include: { lifeguard: { include: { user: true } } },
      });
      if (accepted) {
        redder = { naam: accepted.lifeguard.user.naam, telefoon: accepted.lifeguard.user.telefoon };
      }
    }

    return {
      id: callOut.id,
      reden: callOut.reden,
      start_tijd: callOut.start_tijd,
      eind_tijd: callOut.eind_tijd,
      vergoeding: callOut.vergoeding,
      status: callOut.status,
      redder,
    };
  }

  async cancel(calloutId: string, userId: string): Promise<CallOut> {
    const lifeguardProfile = await this.prisma.lifeguardProfile.findUnique({
      where: { user_id: userId },
    });
    if (!lifeguardProfile) {
      throw new NotFoundException('Reddersprofiel niet gevonden');
    }

    const invite = await this.prisma.callOutResponse.findFirst({
      where: { callout_id: calloutId, lifeguard_id: lifeguardProfile.id },
    });
    if (!invite) {
      throw new NotFoundException('Oproep niet gevonden');
    }
    if (invite.status !== ResponseStatus.geaccepteerd) {
      throw new ConflictException('Je hebt deze oproep niet geaccepteerd');
    }

    const callOut = await this.prisma.callOut.findUniqueOrThrow({
      where: { id: calloutId },
      include: { pool: true },
    });
    if (callOut.status !== CallOutStatus.bevestigd) {
      throw new ConflictException('Deze oproep staat niet meer open om te annuleren');
    }

    await this.prisma.callOutResponse.update({
      where: { id: invite.id },
      data: { status: ResponseStatus.geweigerd, gereageerd_op: new Date() },
    });

    const reopened = await this.prisma.callOut.update({
      where: { id: calloutId },
      data: { status: CallOutStatus.open },
    });

    const lifeguard = await this.prisma.lifeguardProfile.findUniqueOrThrow({
      where: { id: lifeguardProfile.id },
      include: { user: true },
    });
    await this.notificationService.notify(
      callOut.pool.user_id,
      'Redder heeft geannuleerd',
      `${lifeguard.user.naam} kan de shift toch niet invullen — de oproep staat weer open`,
    );

    await this.reNotifyEligibleLifeguards(reopened, callOut.pool);

    return reopened;
  }

  private async reNotifyEligibleLifeguards(callOut: CallOut, pool: Pool): Promise<void> {
    const eligible = await this.matchingService.findEligibleLifeguards(callOut, pool);
    if (eligible.length === 0) {
      return;
    }

    const existing = await this.prisma.callOutResponse.findMany({
      where: { callout_id: callOut.id },
    });
    const existingByLifeguardId = new Map(existing.map((row) => [row.lifeguard_id, row]));

    const newInvites = eligible.filter((lifeguard) => !existingByLifeguardId.has(lifeguard.id));
    if (newInvites.length > 0) {
      await this.prisma.callOutResponse.createMany({
        data: newInvites.map((lifeguard) => ({
          callout_id: callOut.id,
          lifeguard_id: lifeguard.id,
          status: ResponseStatus.uitgenodigd,
        })),
      });
    }

    const toNotify = eligible.filter((lifeguard) => {
      const existingRow = existingByLifeguardId.get(lifeguard.id);
      return !existingRow || existingRow.status === ResponseStatus.uitgenodigd;
    });

    await Promise.allSettled(
      toNotify.map((lifeguard) =>
        this.notificationService.notify(
          lifeguard.user_id,
          'Oproep terug open',
          `${pool.naam} zoekt opnieuw een redder`,
        ),
      ),
    );
  }
}
