import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-local';
import { AuthService, SafeUser } from '../auth.service';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly authService: AuthService) {
    super({ usernameField: 'email', passwordField: 'wachtwoord' });
  }

  async validate(email: string, wachtwoord: string): Promise<SafeUser> {
    const user = await this.authService.validateUser(email, wachtwoord);
    if (!user) {
      throw new UnauthorizedException('Ongeldige inloggegevens');
    }
    return user;
  }
}
