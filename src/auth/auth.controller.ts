import { Body, Controller, HttpCode, HttpStatus, Post, Request, UseGuards } from '@nestjs/common';
import { AuthService, SafeUser } from './auth.service';
import { RegisterLifeguardDto } from './dto/register-lifeguard.dto';
import { RegisterPoolDto } from './dto/register-pool.dto';
import { LoginDto } from './dto/login.dto';
import { LocalAuthGuard } from './guards/local-auth.guard';
import { AuthenticatedUser } from './interfaces/jwt-payload.interface';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register/lifeguard')
  registerLifeguard(@Body() dto: RegisterLifeguardDto): Promise<SafeUser> {
    return this.authService.registerLifeguard(dto);
  }

  @Post('register/pool')
  registerPool(@Body() dto: RegisterPoolDto): Promise<SafeUser> {
    return this.authService.registerPool(dto);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(LocalAuthGuard)
  login(
    @Body() _dto: LoginDto,
    @Request() req: { user: AuthenticatedUser },
  ): { access_token: string; user: AuthenticatedUser } {
    return this.authService.login(req.user);
  }
}
