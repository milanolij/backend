import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Brevet, BrevetStatus, Prisma, Role } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { CreateBrevetDto } from './dto/create-brevet.dto';
import { computeWeergaveStatus } from './brevet-status.util';

export interface BrevetResponse {
  id: string;
  type: Brevet['type'];
  vervaldatum: Date;
  status: BrevetStatus;
  weergave_status: string;
  aangemaakt_op: Date;
}

export interface AdminBrevetResponse extends BrevetResponse {
  lifeguard: {
    naam: string;
    email: string;
    telefoon: string;
    woonplaats: string;
  };
}

type BrevetWithLifeguardUser = Prisma.BrevetGetPayload<{
  include: { lifeguard: { include: { user: true } } };
}>;

const EXTENSION_BY_MIME_TYPE: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
};

@Injectable()
export class BrevettenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
  ) {}

  async create(
    userId: string,
    dto: CreateBrevetDto,
    file: Express.Multer.File,
  ): Promise<BrevetResponse> {
    const lifeguardProfile = await this.prisma.lifeguardProfile.findUnique({
      where: { user_id: userId },
    });
    if (!lifeguardProfile) {
      throw new NotFoundException('Reddersprofiel niet gevonden');
    }

    const extension = EXTENSION_BY_MIME_TYPE[file.mimetype] ?? '.bin';
    const key = `brevetten/${lifeguardProfile.id}/${randomUUID()}${extension}`;
    await this.storageService.upload(key, file.buffer, file.mimetype);

    const brevet = await this.prisma.brevet.create({
      data: {
        lifeguard_id: lifeguardProfile.id,
        type: dto.type,
        vervaldatum: new Date(dto.vervaldatum),
        bestand_url: key,
        status: BrevetStatus.in_behandeling,
      },
    });

    return this.toResponse(brevet);
  }

  async listForLifeguardUser(userId: string): Promise<BrevetResponse[]> {
    const lifeguardProfile = await this.prisma.lifeguardProfile.findUnique({
      where: { user_id: userId },
    });
    if (!lifeguardProfile) {
      throw new NotFoundException('Reddersprofiel niet gevonden');
    }

    const brevetten = await this.prisma.brevet.findMany({
      where: { lifeguard_id: lifeguardProfile.id },
      orderBy: { aangemaakt_op: 'desc' },
    });

    return brevetten.map((brevet) => this.toResponse(brevet));
  }

  async getDownloadUrl(brevetId: string, user: AuthenticatedUser): Promise<{ url: string }> {
    const brevet = await this.prisma.brevet.findUnique({
      where: { id: brevetId },
      include: { lifeguard: true },
    });
    if (!brevet) {
      throw new NotFoundException('Brevet niet gevonden');
    }

    const isOwner = brevet.lifeguard.user_id === user.id;
    const isAdmin = user.role === Role.admin;
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('Je hebt geen toegang tot dit brevet');
    }

    const url = await this.storageService.getSignedDownloadUrl(brevet.bestand_url);
    return { url };
  }

  async listForAdmin(status?: BrevetStatus): Promise<AdminBrevetResponse[]> {
    const brevetten = await this.prisma.brevet.findMany({
      where: status ? { status } : undefined,
      include: { lifeguard: { include: { user: true } } },
      orderBy: { aangemaakt_op: 'asc' },
    });

    return brevetten.map((brevet) => this.toAdminResponse(brevet));
  }

  async updateStatus(
    brevetId: string,
    status: BrevetStatus,
    adminId: string,
  ): Promise<BrevetResponse> {
    const existing = await this.prisma.brevet.findUnique({ where: { id: brevetId } });
    if (!existing) {
      throw new NotFoundException('Brevet niet gevonden');
    }

    const updated = await this.prisma.brevet.update({
      where: { id: brevetId },
      data: {
        status,
        geverifieerd_door: adminId,
        geverifieerd_op: new Date(),
      },
    });

    return this.toResponse(updated);
  }

  private toResponse(brevet: Brevet): BrevetResponse {
    return {
      id: brevet.id,
      type: brevet.type,
      vervaldatum: brevet.vervaldatum,
      status: brevet.status,
      weergave_status: computeWeergaveStatus(brevet.status, brevet.vervaldatum),
      aangemaakt_op: brevet.aangemaakt_op,
    };
  }

  private toAdminResponse(brevet: BrevetWithLifeguardUser): AdminBrevetResponse {
    return {
      ...this.toResponse(brevet),
      lifeguard: {
        naam: brevet.lifeguard.user.naam,
        email: brevet.lifeguard.user.email,
        telefoon: brevet.lifeguard.user.telefoon,
        woonplaats: brevet.lifeguard.woonplaats,
      },
    };
  }
}
