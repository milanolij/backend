import { ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { GeocodingService } from '../geocoding/geocoding.service';

describe('AuthService', () => {
  let authService: AuthService;
  let prisma: {
    user: { findUnique: jest.Mock; create: jest.Mock };
    lifeguardProfile: { create: jest.Mock };
    pool: { create: jest.Mock };
    $transaction: jest.Mock;
  };
  let geocodingService: { geocode: jest.Mock };
  let jwtService: { sign: jest.Mock };

  beforeEach(() => {
    prisma = {
      user: { findUnique: jest.fn(), create: jest.fn() },
      lifeguardProfile: { create: jest.fn() },
      pool: { create: jest.fn() },
      $transaction: jest.fn(async (callback: (tx: unknown) => unknown) =>
        callback({
          user: prisma.user,
          lifeguardProfile: prisma.lifeguardProfile,
          pool: prisma.pool,
        }),
      ),
    };
    geocodingService = { geocode: jest.fn() };
    jwtService = { sign: jest.fn().mockReturnValue('signed-jwt') };

    authService = new AuthService(
      prisma as unknown as PrismaService,
      geocodingService as unknown as GeocodingService,
      jwtService as unknown as JwtService,
    );
  });

  describe('registerLifeguard', () => {
    it('hashes the password, geocodes the woonplaats, and never returns the password', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      geocodingService.geocode.mockResolvedValue({ latitude: 51.05, longitude: 3.72 });
      prisma.user.create.mockResolvedValue({
        id: 'user-1',
        email: 'redder@example.com',
        wachtwoord: 'hashed',
        naam: 'Jan Redder',
        telefoon: '0470000000',
        role: Role.lifeguard,
        aangemaakt_op: new Date(),
        updated_at: new Date(),
      });

      const result = await authService.registerLifeguard({
        email: 'redder@example.com',
        wachtwoord: 'supersecret',
        naam: 'Jan Redder',
        telefoon: '0470000000',
        woonplaats: 'Gent',
      });

      expect(geocodingService.geocode).toHaveBeenCalledWith('Gent');
      expect(prisma.lifeguardProfile.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            user_id: 'user-1',
            woonplaats: 'Gent',
            latitude: 51.05,
            longitude: 3.72,
          }),
        }),
      );
      expect(result).not.toHaveProperty('wachtwoord');

      const createCall = prisma.user.create.mock.calls[0][0];
      expect(createCall.data.wachtwoord).not.toBe('supersecret');
      expect(await bcrypt.compare('supersecret', createCall.data.wachtwoord)).toBe(true);
    });

    it('rejects registration when the email is already in use', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'existing' });

      await expect(
        authService.registerLifeguard({
          email: 'taken@example.com',
          wachtwoord: 'supersecret',
          naam: 'Jan',
          telefoon: '0470000000',
          woonplaats: 'Gent',
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(geocodingService.geocode).not.toHaveBeenCalled();
    });
  });

  describe('registerPool', () => {
    it('persists pool-specific fields and keeps zwembad_naam separate from the contact naam', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      geocodingService.geocode.mockResolvedValue({ latitude: 51.2, longitude: 4.4 });
      prisma.user.create.mockResolvedValue({
        id: 'user-2',
        email: 'pool@example.com',
        wachtwoord: 'hashed',
        naam: 'Marie Contact',
        telefoon: '0470000001',
        role: Role.pool,
        aangemaakt_op: new Date(),
        updated_at: new Date(),
      });

      await authService.registerPool({
        email: 'pool@example.com',
        wachtwoord: 'supersecret',
        naam: 'Marie Contact',
        telefoon: '0470000001',
        zwembad_naam: 'Zwembad De Golf',
        adres: 'Kerkstraat 1, Gent',
        max_diepte_m: 1.4,
        oppervlakte_m2: 180,
      });

      expect(geocodingService.geocode).toHaveBeenCalledWith('Kerkstraat 1, Gent');
      expect(prisma.pool.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            naam: 'Zwembad De Golf',
            adres: 'Kerkstraat 1, Gent',
            max_diepte_m: 1.4,
            oppervlakte_m2: 180,
          }),
        }),
      );
    });
  });

  describe('validateUser', () => {
    it('returns null when the password does not match', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'redder@example.com',
        wachtwoord: await bcrypt.hash('correct-password', 10),
        naam: 'Jan',
        telefoon: '0470000000',
        role: Role.lifeguard,
      });

      const result = await authService.validateUser('redder@example.com', 'wrong-password');
      expect(result).toBeNull();
    });

    it('returns the sanitized user when the password matches', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'redder@example.com',
        wachtwoord: await bcrypt.hash('correct-password', 10),
        naam: 'Jan',
        telefoon: '0470000000',
        role: Role.lifeguard,
      });

      const result = await authService.validateUser('redder@example.com', 'correct-password');
      expect(result).not.toBeNull();
      expect(result).not.toHaveProperty('wachtwoord');
    });
  });
});
