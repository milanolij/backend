import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { PushTokenService } from '../notifications/push-token.service';
import { RegisterPushTokenDto } from '../notifications/dto/register-push-token.dto';
import { UnregisterPushTokenDto } from '../notifications/dto/unregister-push-token.dto';
import { UpdateAvailabilityDto } from './dto/update-availability.dto';
import { UsersService } from './users.service';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly pushTokenService: PushTokenService,
  ) {}

  @Get('me')
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.findById(user.id);
  }

  @Get('me/lifeguard-profile')
  @Roles(Role.lifeguard)
  getMyLifeguardProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.findLifeguardProfile(user.id);
  }

  @Patch('me/lifeguard-profile')
  @Roles(Role.lifeguard)
  updateMyLifeguardProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateAvailabilityDto,
  ) {
    return this.usersService.updateLifeguardProfile(user.id, dto);
  }

  @Delete('me')
  @HttpCode(HttpStatus.OK)
  async deleteMe(@CurrentUser() user: AuthenticatedUser): Promise<{ message: string }> {
    await this.usersService.deleteAccount(user.id);
    return { message: 'Account en bijhorende gegevens zijn verwijderd' };
  }

  @Post('me/push-token')
  async registerPushToken(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: RegisterPushTokenDto,
  ): Promise<{ message: string }> {
    await this.pushTokenService.registerToken(user.id, dto.token, dto.platform);
    return { message: 'Push-token geregistreerd' };
  }

  @Delete('me/push-token')
  @HttpCode(HttpStatus.OK)
  async unregisterPushToken(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UnregisterPushTokenDto,
  ): Promise<{ message: string }> {
    await this.pushTokenService.unregisterToken(user.id, dto.token);
    return { message: 'Push-token verwijderd' };
  }
}
