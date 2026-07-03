import { Module } from '@nestjs/common';
import { NotificationModule } from '../notifications/notification.module';
import { CallOutsController } from './callouts.controller';
import { CallOutsService } from './callouts.service';
import { MatchingService } from './matching.service';

@Module({
  imports: [NotificationModule],
  controllers: [CallOutsController],
  providers: [CallOutsService, MatchingService],
})
export class CallOutsModule {}
