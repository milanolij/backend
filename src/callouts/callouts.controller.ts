import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Body,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { CallOutsService } from './callouts.service';
import { CreateCallOutDto } from './dto/create-callout.dto';

@Controller('callouts')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CallOutsController {
  constructor(private readonly callOutsService: CallOutsService) {}

  @Post()
  @Roles(Role.pool)
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCallOutDto) {
    return this.callOutsService.create(user.id, dto);
  }

  @Get('me')
  @Roles(Role.lifeguard)
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.callOutsService.listForLifeguard(user.id);
  }

  @Get(':id')
  @Roles(Role.lifeguard, Role.pool)
  getConfirmation(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.callOutsService.getConfirmation(id, user);
  }

  @Post(':id/accept')
  @Roles(Role.lifeguard)
  accept(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.callOutsService.accept(id, user.id);
  }

  @Post(':id/decline')
  @Roles(Role.lifeguard)
  @HttpCode(HttpStatus.OK)
  async decline(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ message: string }> {
    await this.callOutsService.decline(id, user.id);
    return { message: 'Oproep geweigerd' };
  }

  @Post(':id/cancel')
  @Roles(Role.lifeguard)
  cancel(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.callOutsService.cancel(id, user.id);
  }
}
