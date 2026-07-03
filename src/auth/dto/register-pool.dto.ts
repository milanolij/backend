import { IsEmail, IsNumber, IsPositive, IsString, MinLength } from 'class-validator';

export class RegisterPoolDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  wachtwoord!: string;

  @IsString()
  @MinLength(1)
  naam!: string; // contact person's name

  @IsString()
  @MinLength(1)
  telefoon!: string;

  @IsString()
  @MinLength(1)
  zwembad_naam!: string;

  @IsString()
  @MinLength(1)
  adres!: string;

  @IsNumber()
  @IsPositive()
  max_diepte_m!: number;

  @IsNumber()
  @IsPositive()
  oppervlakte_m2!: number;
}
