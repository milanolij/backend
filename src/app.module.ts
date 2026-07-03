import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { GeocodingModule } from './geocoding/geocoding.module';
import { StorageModule } from './storage/storage.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { BrevettenModule } from './brevetten/brevetten.module';
import { AdminModule } from './admin/admin.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { NotificationModule } from './notifications/notification.module';
import { CallOutsModule } from './callouts/callouts.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    GeocodingModule,
    StorageModule,
    AuthModule,
    UsersModule,
    BrevettenModule,
    AdminModule,
    DashboardModule,
    NotificationModule,
    CallOutsModule,
  ],
})
export class AppModule {}
