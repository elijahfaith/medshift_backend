import { Global, Module } from '@nestjs/common';
import { GeoController } from './geo/geo.controller';
import { MailService } from './otp/mail.service';
import { OtpService } from './otp/otp.service';
import { GeocodingService } from './geo/geocoding.service';

@Global()
@Module({
  controllers: [GeoController],
  providers: [MailService, OtpService, GeocodingService],
  exports: [MailService, OtpService, GeocodingService],
})
export class CommonModule {}
