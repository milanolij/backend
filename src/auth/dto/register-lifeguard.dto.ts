import { IsEmail, IsString, MinLength } from 'class-validator';

export class RegisterLifeguardDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  wachtwoord!: string;

  @IsString()
  @MinLength(1)
  naam!: string;

  @IsString()
  @MinLength(1)
  telefoon!: string;

  @IsString()
  @MinLength(1)
  woonplaats!: string;
}
