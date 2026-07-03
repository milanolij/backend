import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { BrevettenService } from '../brevetten/brevetten.service';
import { ListBrevettenQueryDto } from './dto/list-brevetten-query.dto';
import { UpdateBrevetStatusDto } from './dto/update-brevet-status.dto';

@Controller('admin/brevetten')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.admin)
export class AdminController {
  constructor(private readonly brevettenService: BrevettenService) {}

  @Get()
  list(@Query() query: ListBrevettenQueryDto) {
    return this.brevettenService.listForAdmin(query.status);
  }

  @Patch(':id/status')
  updateStatus(
    @CurrentUser() admin: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateBrevetStatusDto,
  ) {
    return this.brevettenService.updateStatus(id, dto.status, admin.id);
  }
}
