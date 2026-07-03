import { BadRequestException, Injectable } from '@nestjs/common';
import { Expo } from 'expo-server-sdk';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PushTokenService {
  constructor(private readonly prisma: PrismaService) {}

  async registerToken(userId: string, token: string, platform?: string): Promise<void> {
    if (!Expo.isExpoPushToken(token)) {
      throw new BadRequestException('Ongeldig push-token');
    }

    await this.prisma.pushToken.upsert({
      where: { token },
      update: { user_id: userId, platform },
      create: { user_id: userId, token, platform },
    });
  }

  async unregisterToken(userId: string, token: string): Promise<void> {
    await this.prisma.pushToken.deleteMany({ where: { token, user_id: userId } });
  }

  async removeStaleToken(token: string): Promise<void> {
    await this.prisma.pushToken.deleteMany({ where: { token } });
  }

  async getTokensForUser(userId: string): Promise<string[]> {
    const tokens = await this.prisma.pushToken.findMany({
      where: { user_id: userId },
      select: { token: true },
    });
    return tokens.map((t) => t.token);
  }
}
