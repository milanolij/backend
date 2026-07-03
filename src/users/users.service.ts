import { Injectable, NotFoundException } from '@nestjs/common';
import { LifeguardProfile } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { SafeUser } from '../auth/auth.service';
import { UpdateAvailabilityDto } from './dto/update-availability.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
  ) {}

  async findById(id: string): Promise<SafeUser> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('Gebruiker niet gevonden');
    }
    const { wachtwoord, ...safe } = user;
    return safe;
  }

  async findLifeguardProfile(userId: string) {
    const profile = await this.prisma.lifeguardProfile.findUnique({ where: { user_id: userId } });
    if (!profile) {
      throw new NotFoundException('Reddersprofiel niet gevonden');
    }
    return profile;
  }

  async updateLifeguardProfile(
    userId: string,
    dto: UpdateAvailabilityDto,
  ): Promise<LifeguardProfile> {
    const profile = await this.prisma.lifeguardProfile.findUnique({ where: { user_id: userId } });
    if (!profile) {
      throw new NotFoundException('Reddersprofiel niet gevonden');
    }

    return this.prisma.lifeguardProfile.update({
      where: { user_id: userId },
      data: {
        actiestraal_km: dto.actiestraal_km,
        beschikbare_dagen: dto.beschikbare_dagen,
      },
    });
  }

  async deleteAccount(id: string): Promise<void> {
    const lifeguardProfile = await this.prisma.lifeguardProfile.findUnique({
      where: { user_id: id },
      include: { brevetten: true },
    });

    await this.prisma.user.delete({ where: { id } });

    if (lifeguardProfile) {
      await Promise.allSettled(
        lifeguardProfile.brevetten.map((brevet) => this.storageService.delete(brevet.bestand_url)),
      );
    }
  }
}
