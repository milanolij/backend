import { Module } from '@nestjs/common';
import { BrevettenModule } from '../brevetten/brevetten.module';
import { AdminController } from './admin.controller';

@Module({
  imports: [BrevettenModule],
  controllers: [AdminController],
})
export class AdminModule {}
