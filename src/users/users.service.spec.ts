import { NotFoundException } from '@nestjs/common';
import { Weekday } from '@prisma/client';
import { UsersService } from './users.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: {
    user: { findUnique: jest.Mock; delete: jest.Mock };
    lifeguardProfile: { findUnique: jest.Mock; update: jest.Mock };
  };
  let storageService: { delete: jest.Mock };

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn(), delete: jest.fn() },
      lifeguardProfile: { findUnique: jest.fn(), update: jest.fn() },
    };
    storageService = { delete: jest.fn().mockResolvedValue(undefined) };

    service = new UsersService(
      prisma as unknown as PrismaService,
      storageService as unknown as StorageService,
    );
  });

  describe('deleteAccount', () => {
    it('deletes the user row and cleans up any brevet files in storage', async () => {
      prisma.lifeguardProfile.findUnique.mockResolvedValue({
        id: 'profile-1',
        brevetten: [
          { bestand_url: 'brevetten/profile-1/a.pdf' },
          { bestand_url: 'brevetten/profile-1/b.jpg' },
        ],
      });
      prisma.user.delete.mockResolvedValue({ id: 'user-1' });

      await service.deleteAccount('user-1');

      expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'user-1' } });
      expect(storageService.delete).toHaveBeenCalledWith('brevetten/profile-1/a.pdf');
      expect(storageService.delete).toHaveBeenCalledWith('brevetten/profile-1/b.jpg');
    });

    it('does not touch storage for a pool account without a lifeguard profile', async () => {
      prisma.lifeguardProfile.findUnique.mockResolvedValue(null);
      prisma.user.delete.mockResolvedValue({ id: 'user-2' });

      await service.deleteAccount('user-2');

      expect(storageService.delete).not.toHaveBeenCalled();
    });
  });

  describe('updateLifeguardProfile', () => {
    it('updates the actiestraal and beschikbare dagen for the owning user', async () => {
      prisma.lifeguardProfile.findUnique.mockResolvedValue({ id: 'profile-1' });
      prisma.lifeguardProfile.update.mockResolvedValue({
        id: 'profile-1',
        actiestraal_km: 75,
        beschikbare_dagen: [Weekday.za, Weekday.zo],
      });

      const result = await service.updateLifeguardProfile('user-1', {
        actiestraal_km: 75,
        beschikbare_dagen: [Weekday.za, Weekday.zo],
      });

      expect(prisma.lifeguardProfile.update).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
        data: { actiestraal_km: 75, beschikbare_dagen: [Weekday.za, Weekday.zo] },
      });
      expect(result.actiestraal_km).toBe(75);
    });

    it('throws NotFoundException when the user has no lifeguard profile', async () => {
      prisma.lifeguardProfile.findUnique.mockResolvedValue(null);

      await expect(
        service.updateLifeguardProfile('user-without-profile', { actiestraal_km: 20 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.lifeguardProfile.update).not.toHaveBeenCalled();
    });
  });
});
