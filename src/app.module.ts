import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AdminAuthModule } from './auth/admin/admin.module';
import { UserAuthModule } from './auth/user/user.module';
import { InstitutionAuthModule } from './auth/institution/institution.module';
import { ShiftModule } from './shift/shift.module';
import { TimesheetModule } from './timesheet/timesheet.module';
import { PaymentModule } from './payment/payment.module';
import { VerificationModule } from './verification/verification.module';
import { TrackingModule } from './tracking/tracking.module';
import { WalletModule } from './wallet/wallet.module';
import { JwtStrategy } from './auth/guards/jwt.strategy';
import { ReviewModule } from './review/review.module';
import { ReportModule } from './report/report.module';
import { CommonModule } from './common/common.module';
import { mongoUri } from './common/config/env';
import { LegalController } from './legal/legal.controller';
import { NotificationModule } from './notification/notification.module';
import { CloudinaryModule } from './common/cloudinary/cloudinary.module';

@Module({
  imports: [
    CloudinaryModule,
    CommonModule,
    NotificationModule,
    MongooseModule.forRoot(mongoUri()),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 200, // 200 requests per minute
      },
    ]),
    AdminAuthModule,
    UserAuthModule,
    InstitutionAuthModule,
    ShiftModule,
    TimesheetModule,
    PaymentModule,
    VerificationModule,
    TrackingModule,
    WalletModule,
    ReviewModule,
    ReportModule,
  ],
  controllers: [AppController, LegalController],
  providers: [
    AppService,
    JwtStrategy,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
