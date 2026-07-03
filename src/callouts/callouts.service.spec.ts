import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { BrevetType, CallOutReason, CallOutStatus, Role, ResponseStatus } from '@prisma/client';
import { CallOutsService, CallOutConfirmation } from './callouts.service';
import { PrismaService } from '../prisma/prisma.service';
import { MatchingService } from './matching.service';
import { NotificationService } from '../notifications/notification.service';

const asLifeguard = (id: string) => ({ id, email: 'x@y.com', role: Role.lifeguard });
const asPool = (id: string) => ({ id, email: 'x@y.com', role: Role.pool });

describe('CallOutsService', () => {
  let service: CallOutsService;
  let prisma: {
    pool: { findUnique: jest.Mock };
    callOut: {
      create: jest.Mock;
      updateMany: jest.Mock;
      findUnique: jest.Mock;
      findUniqueOrThrow: jest.Mock;
      update: jest.Mock;
    };
    callOutResponse: {
      createMany: jest.Mock;
      findFirst: jest.Mock;
      findMany: jest.Mock;
      update: jest.Mock;
    };
    lifeguardProfile: { findUnique: jest.Mock; findUniqueOrThrow: jest.Mock };
  };
  let matchingService: { findEligibleLifeguards: jest.Mock };
  let notificationService: { notify: jest.Mock };

  const basePool = {
    id: 'pool-1',
    naam: 'Zwembad De Golf',
    max_diepte_m: 2.0,
    oppervlakte_m2: 300,
    latitude: 51.05,
    longitude: 3.72,
  };

  const baseDto = {
    reden: CallOutReason.tekort,
    aantal_redders_nodig: 1,
    start_tijd: '2026-07-06T10:00:00Z',
    eind_tijd: '2026-07-06T14:00:00Z',
    vergoeding: 50,
  };

  beforeEach(() => {
    prisma = {
      pool: { findUnique: jest.fn() },
      callOut: {
        create: jest.fn(),
        updateMany: jest.fn(),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        update: jest.fn(),
      },
      callOutResponse: {
        createMany: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      lifeguardProfile: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
    };
    matchingService = { findEligibleLifeguards: jest.fn() };
    notificationService = { notify: jest.fn().mockResolvedValue(undefined) };

    service = new CallOutsService(
      prisma as unknown as PrismaService,
      matchingService as unknown as MatchingService,
      notificationService as unknown as NotificationService,
    );
  });

  it('auto-suggests hoger_redder for a deep/large pool when no override is given', async () => {
    prisma.pool.findUnique.mockResolvedValue(basePool);
    prisma.callOut.create.mockResolvedValue({
      id: 'callout-1',
      status: CallOutStatus.open,
      vereist_brevet_type: BrevetType.hoger_redder,
    });
    matchingService.findEligibleLifeguards.mockResolvedValue([]);

    await service.create('pool-user-1', baseDto);

    expect(prisma.callOut.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ vereist_brevet_type: BrevetType.hoger_redder }),
      }),
    );
  });

  it('respects an explicit vereist_brevet_type override', async () => {
    prisma.pool.findUnique.mockResolvedValue(basePool);
    prisma.callOut.create.mockResolvedValue({
      id: 'callout-1',
      status: CallOutStatus.open,
      vereist_brevet_type: BrevetType.basisredder,
    });
    matchingService.findEligibleLifeguards.mockResolvedValue([]);

    await service.create('pool-user-1', {
      ...baseDto,
      vereist_brevet_type: BrevetType.basisredder,
    });

    expect(prisma.callOut.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ vereist_brevet_type: BrevetType.basisredder }),
      }),
    );
  });

  it('rejects when eind_tijd is not after start_tijd', async () => {
    prisma.pool.findUnique.mockResolvedValue(basePool);

    await expect(
      service.create('pool-user-1', {
        ...baseDto,
        start_tijd: '2026-07-06T14:00:00Z',
        eind_tijd: '2026-07-06T10:00:00Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.callOut.create).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when the caller has no pool profile', async () => {
    prisma.pool.findUnique.mockResolvedValue(null);

    await expect(service.create('user-without-pool', baseDto)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('creates an invite (CallOutResponse) and notifies each eligible lifeguard', async () => {
    prisma.pool.findUnique.mockResolvedValue(basePool);
    prisma.callOut.create.mockResolvedValue({
      id: 'callout-1',
      status: CallOutStatus.open,
      vereist_brevet_type: BrevetType.hoger_redder,
    });
    matchingService.findEligibleLifeguards.mockResolvedValue([
      { id: 'lg-1', user_id: 'user-lg-1' },
      { id: 'lg-2', user_id: 'user-lg-2' },
    ]);

    const result = await service.create('pool-user-1', baseDto);

    expect(prisma.callOutResponse.createMany).toHaveBeenCalledWith({
      data: [
        { callout_id: 'callout-1', lifeguard_id: 'lg-1', status: ResponseStatus.uitgenodigd },
        { callout_id: 'callout-1', lifeguard_id: 'lg-2', status: ResponseStatus.uitgenodigd },
      ],
    });
    expect(notificationService.notify).toHaveBeenCalledTimes(2);
    expect(notificationService.notify).toHaveBeenCalledWith(
      'user-lg-1',
      expect.any(String),
      expect.any(String),
    );
    expect(result.redders_uitgenodigd).toBe(2);
  });

  it('does not create invites when no lifeguards are eligible', async () => {
    prisma.pool.findUnique.mockResolvedValue(basePool);
    prisma.callOut.create.mockResolvedValue({
      id: 'callout-1',
      status: CallOutStatus.open,
      vereist_brevet_type: BrevetType.hoger_redder,
    });
    matchingService.findEligibleLifeguards.mockResolvedValue([]);

    const result = await service.create('pool-user-1', baseDto);

    expect(prisma.callOutResponse.createMany).not.toHaveBeenCalled();
    expect(notificationService.notify).not.toHaveBeenCalled();
    expect(result.redders_uitgenodigd).toBe(0);
  });

  describe('listForLifeguard', () => {
    it('returns open invitations sorted by distance', async () => {
      prisma.lifeguardProfile.findUnique.mockResolvedValue({
        id: 'lg-1',
        latitude: 51.05,
        longitude: 3.72,
      });
      prisma.callOutResponse.findMany.mockResolvedValue([
        {
          callout: {
            id: 'callout-far',
            reden: CallOutReason.tekort,
            vereist_brevet_type: BrevetType.hoger_redder,
            start_tijd: new Date('2026-07-06T10:00:00Z'),
            eind_tijd: new Date('2026-07-06T14:00:00Z'),
            pool: { naam: 'Ver Zwembad', latitude: 50.8503, longitude: 4.3517 },
          },
        },
        {
          callout: {
            id: 'callout-near',
            reden: CallOutReason.ziekte,
            vereist_brevet_type: BrevetType.basisredder,
            start_tijd: new Date('2026-07-06T10:00:00Z'),
            eind_tijd: new Date('2026-07-06T14:00:00Z'),
            pool: { naam: 'Nabij Zwembad', latitude: 51.06, longitude: 3.73 },
          },
        },
      ]);

      const result = await service.listForLifeguard('user-1');

      expect(result.map((r) => r.id)).toEqual(['callout-near', 'callout-far']);
      expect(result[0].zwembad).toBe('Nabij Zwembad');
    });

    it('throws NotFoundException without a lifeguard profile', async () => {
      prisma.lifeguardProfile.findUnique.mockResolvedValue(null);

      await expect(service.listForLifeguard('user-without-profile')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('accept', () => {
    beforeEach(() => {
      prisma.lifeguardProfile.findUnique.mockResolvedValue({ id: 'lg-1' });
      prisma.lifeguardProfile.findUniqueOrThrow.mockResolvedValue({
        id: 'lg-1',
        user: { naam: 'Jan Redder' },
      });
      prisma.callOut.findUniqueOrThrow.mockResolvedValue({
        id: 'callout-1',
        status: CallOutStatus.bevestigd,
        pool: { user_id: 'pool-user-1' },
      });
      prisma.callOutResponse.findMany.mockResolvedValue([]);
    });

    it('wins the race, confirms the callout, and notifies the pool', async () => {
      prisma.callOutResponse.findFirst.mockResolvedValue({
        id: 'response-1',
        status: ResponseStatus.uitgenodigd,
      });
      prisma.callOut.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.accept('callout-1', 'user-1');

      expect(prisma.callOut.updateMany).toHaveBeenCalledWith({
        where: { id: 'callout-1', status: CallOutStatus.open },
        data: { status: CallOutStatus.bevestigd },
      });
      expect(prisma.callOutResponse.update).toHaveBeenCalledWith({
        where: { id: 'response-1' },
        data: { status: ResponseStatus.geaccepteerd, gereageerd_op: expect.any(Date) },
      });
      expect(notificationService.notify).toHaveBeenCalledWith(
        'pool-user-1',
        expect.any(String),
        expect.stringContaining('Jan Redder'),
      );
      expect(result.status).toBe(CallOutStatus.bevestigd);
    });

    it('loses the race when someone else already claimed it', async () => {
      prisma.callOutResponse.findFirst.mockResolvedValue({
        id: 'response-1',
        status: ResponseStatus.uitgenodigd,
      });
      prisma.callOut.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.accept('callout-1', 'user-1')).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.callOutResponse.update).not.toHaveBeenCalled();
    });

    it('rejects when the lifeguard already responded', async () => {
      prisma.callOutResponse.findFirst.mockResolvedValue({
        id: 'response-1',
        status: ResponseStatus.geweigerd,
      });

      await expect(service.accept('callout-1', 'user-1')).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.callOut.updateMany).not.toHaveBeenCalled();
    });

    it('rejects when the lifeguard was never invited', async () => {
      prisma.callOutResponse.findFirst.mockResolvedValue(null);

      await expect(service.accept('callout-1', 'user-1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('notifies the other invited lifeguards that the shift is filled', async () => {
      prisma.callOutResponse.findFirst.mockResolvedValue({
        id: 'response-1',
        status: ResponseStatus.uitgenodigd,
      });
      prisma.callOut.updateMany.mockResolvedValue({ count: 1 });
      prisma.callOutResponse.findMany.mockResolvedValue([
        { id: 'response-2', lifeguard: { user_id: 'user-2' } },
        { id: 'response-3', lifeguard: { user_id: 'user-3' } },
      ]);

      await service.accept('callout-1', 'user-1');

      expect(notificationService.notify).toHaveBeenCalledWith(
        'user-2',
        expect.any(String),
        expect.stringContaining('ingevuld'),
      );
      expect(notificationService.notify).toHaveBeenCalledWith(
        'user-3',
        expect.any(String),
        expect.stringContaining('ingevuld'),
      );
    });
  });

  describe('decline', () => {
    it('marks the invitation as geweigerd', async () => {
      prisma.lifeguardProfile.findUnique.mockResolvedValue({ id: 'lg-1' });
      prisma.callOutResponse.findFirst.mockResolvedValue({
        id: 'response-1',
        status: ResponseStatus.uitgenodigd,
      });

      await service.decline('callout-1', 'user-1');

      expect(prisma.callOutResponse.update).toHaveBeenCalledWith({
        where: { id: 'response-1' },
        data: { status: ResponseStatus.geweigerd, gereageerd_op: expect.any(Date) },
      });
    });

    it('rejects when already responded', async () => {
      prisma.lifeguardProfile.findUnique.mockResolvedValue({ id: 'lg-1' });
      prisma.callOutResponse.findFirst.mockResolvedValue({
        id: 'response-1',
        status: ResponseStatus.geaccepteerd,
      });

      await expect(service.decline('callout-1', 'user-1')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('rejects when never invited', async () => {
      prisma.lifeguardProfile.findUnique.mockResolvedValue({ id: 'lg-1' });
      prisma.callOutResponse.findFirst.mockResolvedValue(null);

      await expect(service.decline('callout-1', 'user-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('getConfirmation', () => {
    beforeEach(() => {
      prisma.lifeguardProfile.findUnique.mockResolvedValue({ id: 'lg-1' });
      prisma.callOut.findUniqueOrThrow.mockResolvedValue({
        id: 'callout-1',
        status: CallOutStatus.bevestigd,
        vergoeding: 60,
        start_tijd: new Date('2026-07-06T10:00:00Z'),
        eind_tijd: new Date('2026-07-06T14:00:00Z'),
        reden: CallOutReason.tekort,
        pool: {
          naam: 'Zwembad De Golf',
          adres: 'Kerkstraat 1, Gent',
          user: { naam: 'Marie Contact', telefoon: '0470000099' },
        },
      });
    });

    it('returns full contact details for the accepting lifeguard', async () => {
      prisma.callOutResponse.findFirst.mockResolvedValue({
        id: 'response-1',
        status: ResponseStatus.geaccepteerd,
      });

      const result = (await service.getConfirmation(
        'callout-1',
        asLifeguard('user-1'),
      )) as CallOutConfirmation;

      expect(result.adres).toBe('Kerkstraat 1, Gent');
      expect(result.contactpersoon).toBe('Marie Contact');
      expect(result.telefoon).toBe('0470000099');
      expect(result.vergoeding).toBe(60);
    });

    it('denies a lifeguard who was only invited, not accepted', async () => {
      prisma.callOutResponse.findFirst.mockResolvedValue({
        id: 'response-1',
        status: ResponseStatus.uitgenodigd,
      });

      await expect(
        service.getConfirmation('callout-1', asLifeguard('user-1')),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('throws NotFoundException when there is no response at all', async () => {
      prisma.callOutResponse.findFirst.mockResolvedValue(null);

      await expect(
        service.getConfirmation('callout-1', asLifeguard('user-1')),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('getConfirmation (pool view)', () => {
    it('shows the accepted lifeguard naam+telefoon once bevestigd', async () => {
      prisma.callOut.findUnique.mockResolvedValue({
        id: 'callout-1',
        status: CallOutStatus.bevestigd,
        reden: CallOutReason.tekort,
        vergoeding: 60,
        start_tijd: new Date('2026-07-06T10:00:00Z'),
        eind_tijd: new Date('2026-07-06T14:00:00Z'),
        pool: { id: 'pool-1', user_id: 'pool-user-1' },
      });
      prisma.callOutResponse.findFirst.mockResolvedValue({
        id: 'response-1',
        lifeguard: { user: { naam: 'Jan Redder', telefoon: '0470000000' } },
      });

      const result = await service.getConfirmation('callout-1', asPool('pool-user-1'));

      expect(result).toEqual(
        expect.objectContaining({
          redder: { naam: 'Jan Redder', telefoon: '0470000000' },
        }),
      );
    });

    it('returns redder: null while nobody has accepted yet', async () => {
      prisma.callOut.findUnique.mockResolvedValue({
        id: 'callout-1',
        status: CallOutStatus.open,
        reden: CallOutReason.tekort,
        vergoeding: 60,
        start_tijd: new Date('2026-07-06T10:00:00Z'),
        eind_tijd: new Date('2026-07-06T14:00:00Z'),
        pool: { id: 'pool-1', user_id: 'pool-user-1' },
      });

      const result = await service.getConfirmation('callout-1', asPool('pool-user-1'));

      expect(result).toEqual(expect.objectContaining({ redder: null }));
      expect(prisma.callOutResponse.findFirst).not.toHaveBeenCalled();
    });

    it('denies a pool that does not own this callout', async () => {
      prisma.callOut.findUnique.mockResolvedValue({
        id: 'callout-1',
        status: CallOutStatus.open,
        pool: { id: 'pool-1', user_id: 'someone-else' },
      });

      await expect(
        service.getConfirmation('callout-1', asPool('pool-user-1')),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('cancel', () => {
    beforeEach(() => {
      prisma.lifeguardProfile.findUnique.mockResolvedValue({ id: 'lg-1' });
      prisma.lifeguardProfile.findUniqueOrThrow.mockResolvedValue({
        id: 'lg-1',
        user: { naam: 'Jan Redder' },
      });
      prisma.callOut.findUniqueOrThrow.mockResolvedValue({
        id: 'callout-1',
        status: CallOutStatus.bevestigd,
        start_tijd: new Date('2026-07-06T10:00:00Z'),
        vereist_brevet_type: BrevetType.hoger_redder,
        pool: { id: 'pool-1', naam: 'Zwembad De Golf', user_id: 'pool-user-1' },
      });
      prisma.callOut.update.mockResolvedValue({
        id: 'callout-1',
        status: CallOutStatus.open,
      });
      matchingService.findEligibleLifeguards.mockResolvedValue([]);
      prisma.callOutResponse.findMany.mockResolvedValue([]);
    });

    it('reopens the callout, marks the canceller as geweigerd, and notifies the pool', async () => {
      prisma.callOutResponse.findFirst.mockResolvedValue({
        id: 'response-1',
        status: ResponseStatus.geaccepteerd,
      });

      const result = await service.cancel('callout-1', 'user-1');

      expect(prisma.callOutResponse.update).toHaveBeenCalledWith({
        where: { id: 'response-1' },
        data: { status: ResponseStatus.geweigerd, gereageerd_op: expect.any(Date) },
      });
      expect(prisma.callOut.update).toHaveBeenCalledWith({
        where: { id: 'callout-1' },
        data: { status: CallOutStatus.open },
      });
      expect(notificationService.notify).toHaveBeenCalledWith(
        'pool-user-1',
        expect.any(String),
        expect.stringContaining('Jan Redder'),
      );
      expect(result.status).toBe(CallOutStatus.open);
    });

    it('rejects cancelling a callout the lifeguard never accepted', async () => {
      prisma.callOutResponse.findFirst.mockResolvedValue({
        id: 'response-1',
        status: ResponseStatus.uitgenodigd,
      });

      await expect(service.cancel('callout-1', 'user-1')).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.callOut.update).not.toHaveBeenCalled();
    });

    it('invites newly eligible lifeguards and re-notifies still-pending ones', async () => {
      prisma.callOutResponse.findFirst.mockResolvedValue({
        id: 'response-1',
        status: ResponseStatus.geaccepteerd,
      });
      matchingService.findEligibleLifeguards.mockResolvedValue([
        { id: 'lg-new', user_id: 'user-new' },
        { id: 'lg-still-pending', user_id: 'user-pending' },
        { id: 'lg-1', user_id: 'user-1' }, // the canceller themself, now declined
      ]);
      prisma.callOutResponse.findMany.mockResolvedValue([
        { lifeguard_id: 'lg-still-pending', status: ResponseStatus.uitgenodigd },
        { lifeguard_id: 'lg-1', status: ResponseStatus.geweigerd },
      ]);

      await service.cancel('callout-1', 'user-1');

      expect(prisma.callOutResponse.createMany).toHaveBeenCalledWith({
        data: [
          { callout_id: 'callout-1', lifeguard_id: 'lg-new', status: ResponseStatus.uitgenodigd },
        ],
      });
      expect(notificationService.notify).toHaveBeenCalledWith(
        'user-new',
        expect.any(String),
        expect.any(String),
      );
      expect(notificationService.notify).toHaveBeenCalledWith(
        'user-pending',
        expect.any(String),
        expect.any(String),
      );
      expect(notificationService.notify).not.toHaveBeenCalledWith(
        'user-1',
        expect.any(String),
        expect.any(String),
      );
    });
  });
});
