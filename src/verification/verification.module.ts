import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  LicensingCouncil,
  LicensingCouncilSchema,
} from '../verification/schemas/licensing-council.schema';
import {
  VerificationRequest,
  VerificationRequestSchema,
} from '../verification/schemas/verification-request.schema';
import {
  User,
  UserSchema,
} from '../auth/user/schemas/user.schema';
import { VerificationController } from './verification.controller';
import { VerificationService } from './verification.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: LicensingCouncil.name, schema: LicensingCouncilSchema },
      { name: VerificationRequest.name, schema: VerificationRequestSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  controllers: [VerificationController],
  providers: [VerificationService],
})
export class VerificationModule {}
