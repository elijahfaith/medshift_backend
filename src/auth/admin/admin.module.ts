import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { jwtSecret } from '../../common/config/env';
import {
  Admin,
  AdminSchema,
} from '../../auth/admin/schemas/admin.schema';
import {
  Institution,
  InstitutionSchema,
} from '../../auth/institution/schemas/institution.schema';
import {
  User,
  UserSchema,
} from '../../auth/user/schemas/user.schema';
import {
  Shift,
  ShiftSchema,
} from '../../shift/schemas/shift.schema';
import {
  ShiftApplicant,
  ShiftApplicantSchema,
} from '../../shift/schemas/shift-applicant.schema';
import {
  Timesheet,
  TimesheetSchema,
} from '../../timesheet/schemas/timesheet.schema';
import {
  EscrowPayment,
  EscrowPaymentSchema,
} from '../../payment/schemas/payment.schema';
import {
  ListingPayment,
  ListingPaymentSchema,
} from '../../payment/schemas/listing-payment.schema';
import {
  Review,
  ReviewSchema,
} from '../../review/schemas/review.schema';
import {
  Report,
  ReportSchema,
} from '../../report/schemas/report.schema';
import {
  VerificationRequest,
  VerificationRequestSchema,
} from '../../verification/schemas/verification-request.schema';
import { AdminAuthController } from './admin.controller';
import { AdminAuthService } from './admin.service';
import { ShiftModule } from '../../shift/shift.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Admin.name, schema: AdminSchema },
      { name: Institution.name, schema: InstitutionSchema },
      { name: User.name, schema: UserSchema },
      { name: Shift.name, schema: ShiftSchema },
      { name: ShiftApplicant.name, schema: ShiftApplicantSchema },
      { name: Timesheet.name, schema: TimesheetSchema },
      { name: EscrowPayment.name, schema: EscrowPaymentSchema },
      { name: ListingPayment.name, schema: ListingPaymentSchema },
      { name: Review.name, schema: ReviewSchema },
      { name: Report.name, schema: ReportSchema },
      { name: VerificationRequest.name, schema: VerificationRequestSchema },
    ]),
    JwtModule.register({
      secret: jwtSecret(),
      signOptions: { expiresIn: '7d' },
    }),
    ShiftModule,
  ],
  controllers: [AdminAuthController],
  providers: [AdminAuthService],
})
export class AdminAuthModule {}
