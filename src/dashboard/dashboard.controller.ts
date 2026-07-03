import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { join } from 'path';

@Controller('dashboard')
export class DashboardController {
  @Get()
  serve(@Res() res: Response): void {
    res.sendFile(join(__dirname, '..', '..', 'public', 'dashboard', 'index.html'));
  }
}
