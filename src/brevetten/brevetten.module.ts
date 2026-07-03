import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { BrevettenController } from './brevetten.controller';
import { BrevettenService } from './brevetten.service';

@Module({
  imports: [StorageModule],
  controllers: [BrevettenController],
  providers: [BrevettenService],
  exports: [BrevettenService],
})
export class BrevettenModule {}
