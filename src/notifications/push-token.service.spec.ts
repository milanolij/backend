import { BadRequestException } from '@nestjs/common';
import { PushTokenService } from './push-token.service';
import { PrismaService } from '../prisma/prisma.service';

const VALID_TOKEN = 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]';

describe('PushTokenService', () => {
  let service: PushTokenService;
  let prisma: {
    pushToken: { upsert: jest.Mock; deleteMany: jest.Mock; findMany: jest.Mock };
  };

  beforeEach(() => {
    prisma = {
      pushToken: { upsert: jest.fn(), deleteMany: jest.fn(), findMany: jest.fn() },
    };
    service = new PushTokenService(prisma as unknown as PrismaService);
  });

  describe('registerToken', () => {
    it('upserts by token so re-registering the same token never duplicates', async () => {
      prisma.pushToken.upsert.mockResolvedValue({ id: 'pt-1' });

      await service.registerToken('user-1', VALID_TOKEN, 'android');

      expect(prisma.pushToken.upsert).toHaveBeenCalledWith({
        where: { token: VALID_TOKEN },
        update: { user_id: 'user-1', platform: 'android' },
        create: { user_id: 'user-1', token: VALID_TOKEN, platform: 'android' },
      });
    });

    it('rejects a malformed token without hitting the database', async () => {
      await expect(service.registerToken('user-1', 'not-a-real-token')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.pushToken.upsert).not.toHaveBeenCalled();
    });
  });

  describe('unregisterToken', () => {
    it('scopes the delete to the owning user', async () => {
      prisma.pushToken.deleteMany.mockResolvedValue({ count: 1 });

      await service.unregisterToken('user-1', VALID_TOKEN);

      expect(prisma.pushToken.deleteMany).toHaveBeenCalledWith({
        where: { token: VALID_TOKEN, user_id: 'user-1' },
      });
    });

    it('does not throw when the token was never registered', async () => {
      prisma.pushToken.deleteMany.mockResolvedValue({ count: 0 });

      await expect(service.unregisterToken('user-1', VALID_TOKEN)).resolves.toBeUndefined();
    });
  });

  describe('getTokensForUser', () => {
    it('returns a flat list of token strings', async () => {
      prisma.pushToken.findMany.mockResolvedValue([{ token: 'a' }, { token: 'b' }]);

      const tokens = await service.getTokensForUser('user-1');

      expect(tokens).toEqual(['a', 'b']);
    });
  });
});
