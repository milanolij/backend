import {
  Body,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseFilePipeBuilder,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { BrevettenService } from './brevetten.service';
import { CreateBrevetDto } from './dto/create-brevet.dto';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_FILE_TYPES = /^(image\/jpe?g|image\/png|application\/pdf)$/i;

@Controller('brevetten')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BrevettenController {
  constructor(private readonly brevettenService: BrevettenService) {}

  @Post()
  @Roles(Role.lifeguard)
  @UseInterceptors(FileInterceptor('bestand'))
  upload(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateBrevetDto,
    @UploadedFile(
      new ParseFilePipeBuilder()
        .addFileTypeValidator({ fileType: ALLOWED_FILE_TYPES, skipMagicNumbersValidation: true })
        .addMaxSizeValidator({ maxSize: MAX_FILE_SIZE_BYTES })
        .build({ errorHttpStatusCode: HttpStatus.BAD_REQUEST }),
    )
    file: Express.Multer.File,
  ) {
    return this.brevettenService.create(user.id, dto, file);
  }

  @Get('me')
  @Roles(Role.lifeguard)
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.brevettenService.listForLifeguardUser(user.id);
  }

  @Get(':id/download-url')
  getDownloadUrl(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.brevettenService.getDownloadUrl(id, user);
  }
}
