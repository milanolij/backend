import { ConflictException, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role, User } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { GeocodingService } from '../geocoding/geocoding.service';
import { RegisterLifeguardDto } from './dto/register-lifeguard.dto';
import { RegisterPoolDto } from './dto/register-pool.dto';
import { AuthenticatedUser, JwtPayload } from './interfaces/jwt-payload.interface';

const SALT_ROUNDS = 10;

export type SafeUser = Omit<User, 'wachtwoord'>;

function toSafeUser(user: User): SafeUser {
  const { wachtwoord, ...safe } = user;
  return safe;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geocodingService: GeocodingService,
    private readonly jwtService: JwtService,
  ) {}

  async registerLifeguard(dto: RegisterLifeguardDto): Promise<SafeUser> {
    await this.assertEmailAvailable(dto.email);
    const { latitude, longitude } = await this.geocodingService.geocode(dto.woonplaats);
    const hashed = await bcrypt.hash(dto.wachtwoord, SALT_ROUNDS);

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: dto.email,
          wachtwoord: hashed,
          naam: dto.naam,
          telefoon: dto.telefoon,
          role: Role.lifeguard,
        },
      });

      await tx.lifeguardProfile.create({
        data: {
          user_id: created.id,
          woonplaats: dto.woonplaats,
          latitude,
          longitude,
        },
      });

      return created;
    });

    return toSafeUser(user);
  }

  async registerPool(dto: RegisterPoolDto): Promise<SafeUser> {
    await this.assertEmailAvailable(dto.email);
    const { latitude, longitude } = await this.geocodingService.geocode(dto.adres);
    const hashed = await bcrypt.hash(dto.wachtwoord, SALT_ROUNDS);

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: dto.email,
          wachtwoord: hashed,
          naam: dto.naam,
          telefoon: dto.telefoon,
          role: Role.pool,
        },
      });

      await tx.pool.create({
        data: {
          user_id: created.id,
          naam: dto.zwembad_naam,
          adres: dto.adres,
          latitude,
          longitude,
          max_diepte_m: dto.max_diepte_m,
          oppervlakte_m2: dto.oppervlakte_m2,
        },
      });

      return created;
    });

    return toSafeUser(user);
  }

  async validateUser(email: string, wachtwoord: string): Promise<SafeUser | null> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      return null;
    }

    const passwordMatches = await bcrypt.compare(wachtwoord, user.wachtwoord);
    if (!passwordMatches) {
      return null;
    }

    return toSafeUser(user);
  }

  login(user: AuthenticatedUser): { access_token: string; user: AuthenticatedUser } {
    const payload: JwtPayload = { sub: user.id, email: user.email, role: user.role };
    return {
      access_token: this.jwtService.sign(payload),
      user,
    };
  }

  private async assertEmailAvailable(email: string): Promise<void> {
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('E-mailadres is al in gebruik');
    }
  }
}
