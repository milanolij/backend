import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { BrevetStatus, BrevetType, Role } from '@prisma/client';
import { BrevettenService } from './brevetten.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

describe('BrevettenService', () => {
  let service: BrevettenService;
  let prisma: {
    lifeguardProfile: { findUnique: jest.Mock };
    brevet: { create: jest.Mock; findMany: jest.Mock; findUnique: jest.Mock; update: jest.Mock };
  };
  let storageService: { upload: jest.Mock; getSignedDownloadUrl: jest.Mock; delete: jest.Mock };

  beforeEach(() => {
    prisma = {
      lifeguardProfile: { findUnique: jest.fn() },
      brevet: { create: jest.fn(), findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    };
    storageService = {
      upload: jest.fn().mockResolvedValue(undefined),
      getSignedDownloadUrl: jest.fn().mockResolvedValue('https://signed-url.example.com/x'),
      delete: jest.fn().mockResolvedValue(undefined),
    };

    service = new BrevettenService(
      prisma as unknown as PrismaService,
      storageService as unknown as StorageService,
    );
  });

  describe('create', () => {
    it('uploads the file under a lifeguard-scoped key and stores it as in_behandeling', async () => {
      prisma.lifeguardProfile.findUnique.mockResolvedValue({ id: 'profile-1' });
      prisma.brevet.create.mockResolvedValue({
        id: 'brevet-1',
        type: BrevetType.hoger_redder,
        vervaldatum: new Date('2027-01-01'),
        status: BrevetStatus.in_behandeling,
        aangemaakt_op: new Date(),
      });

      const file = {
        buffer: Buffer.from('pdf-bytes'),
        mimetype: 'application/pdf',
      } as Express.Multer.File;

      const result = await service.create(
        'user-1',
        { type: BrevetType.hoger_redder, vervaldatum: '2027-01-01' },
        file,
      );

      expect(storageService.upload).toHaveBeenCalledWith(
        expect.stringMatching(/^brevetten\/profile-1\/.+\.pdf$/),
        file.buffer,
        'application/pdf',
      );
      expect(prisma.brevet.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            lifeguard_id: 'profile-1',
            status: BrevetStatus.in_behandeling,
          }),
        }),
      );
      expect(result.weergave_status).toBe('in_behandeling');
    });

    it('rejects when the uploading user has no lifeguard profile', async () => {
      prisma.lifeguardProfile.findUnique.mockResolvedValue(null);

      await expect(
        service.create(
          'user-without-profile',
          { type: BrevetType.hoger_redder, vervaldatum: '2027-01-01' },
          { buffer: Buffer.from(''), mimetype: 'application/pdf' } as Express.Multer.File,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(storageService.upload).not.toHaveBeenCalled();
    });
  });

  describe('getDownloadUrl', () => {
    const brevet = {
      id: 'brevet-1',
      bestand_url: 'brevetten/profile-1/file.pdf',
      lifeguard: { user_id: 'owner-user-id' },
    };

    it('returns a signed url for the owning lifeguard', async () => {
      prisma.brevet.findUnique.mockResolvedValue(brevet);

      const result = await service.getDownloadUrl('brevet-1', {
        id: 'owner-user-id',
        email: 'a@b.com',
        role: Role.lifeguard,
      });

      expect(result.url).toBe('https://signed-url.example.com/x');
    });

    it('returns a signed url for an admin', async () => {
      prisma.brevet.findUnique.mockResolvedValue(brevet);

      const result = await service.getDownloadUrl('brevet-1', {
        id: 'some-admin-id',
        email: 'admin@b.com',
        role: Role.admin,
      });

      expect(result.url).toBe('https://signed-url.example.com/x');
    });

    it('denies access to a different lifeguard', async () => {
      prisma.brevet.findUnique.mockResolvedValue(brevet);

      await expect(
        service.getDownloadUrl('brevet-1', {
          id: 'someone-else',
          email: 'x@y.com',
          role: Role.lifeguard,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('throws NotFoundException when the brevet does not exist', async () => {
      prisma.brevet.findUnique.mockResolvedValue(null);

      await expect(
        service.getDownloadUrl('missing', { id: 'x', email: 'x@y.com', role: Role.admin }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('listForAdmin', () => {
    it('includes the lifeguard contact info alongside each brevet', async () => {
      prisma.brevet.findMany.mockResolvedValue([
        {
          id: 'brevet-1',
          type: BrevetType.hoger_redder,
          vervaldatum: new Date('2027-01-01'),
          status: BrevetStatus.in_behandeling,
          aangemaakt_op: new Date(),
          lifeguard: {
            woonplaats: 'Gent',
            user: { naam: 'Jan Redder', email: 'jan@example.com', telefoon: '0470000000' },
          },
        },
      ]);

      const result = await service.listForAdmin();

      expect(prisma.brevet.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: undefined }),
      );
      expect(result[0].lifeguard).toEqual({
        naam: 'Jan Redder',
        email: 'jan@example.com',
        telefoon: '0470000000',
        woonplaats: 'Gent',
      });
    });

    it('filters by status when provided', async () => {
      prisma.brevet.findMany.mockResolvedValue([]);

      await service.listForAdmin(BrevetStatus.in_behandeling);

      expect(prisma.brevet.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: BrevetStatus.in_behandeling } }),
      );
    });
  });

  describe('updateStatus', () => {
    it('sets the reviewing admin and timestamp when approving', async () => {
      prisma.brevet.findUnique.mockResolvedValue({ id: 'brevet-1' });
      prisma.brevet.update.mockResolvedValue({
        id: 'brevet-1',
        type: BrevetType.hoger_redder,
        vervaldatum: new Date('2027-01-01'),
        status: BrevetStatus.geverifieerd,
        aangemaakt_op: new Date(),
      });

      const result = await service.updateStatus('brevet-1', BrevetStatus.geverifieerd, 'admin-1');

      expect(prisma.brevet.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'brevet-1' },
          data: expect.objectContaining({
            status: BrevetStatus.geverifieerd,
            geverifieerd_door: 'admin-1',
          }),
        }),
      );
      expect(result.status).toBe(BrevetStatus.geverifieerd);
    });

    it('throws NotFoundException for a missing brevet', async () => {
      prisma.brevet.findUnique.mockResolvedValue(null);

      await expect(
        service.updateStatus('missing', BrevetStatus.afgekeurd, 'admin-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.brevet.update).not.toHaveBeenCalled();
    });
  });
});
