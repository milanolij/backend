import { Module } from '@nestjs/common';
import { NotificationService } from './notification.service';
import { PushTokenService } from './push-token.service';

@Module({
  providers: [NotificationService, PushTokenService],
  exports: [NotificationService, PushTokenService],
})
export class NotificationModule {}
