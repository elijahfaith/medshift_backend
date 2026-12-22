import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Shift,
  ShiftSchema,
} from '../shift/schemas/shift.schema';
import {
  ShiftApplicant,
  ShiftApplicantSchema,
} from '../shift/schemas/shift-applicant.schema';
import {
  User,
  UserSchema,
} from '../auth/user/schemas/user.schema';
import {
  Institution,
  InstitutionSchema,
} from '../auth/institution/schemas/institution.schema';
import {
  Timesheet,
  TimesheetSchema,
} from '../timesheet/schemas/timesheet.schema';
import {
  SystemConfig,
  SystemConfigSchema,
} from '../payment/schemas/config.schema';
import { ShiftController } from './shift.controller';
import { ShiftService } from './shift.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Shift.name, schema: ShiftSchema },
      { name: ShiftApplicant.name, schema: ShiftApplicantSchema },
      { name: User.name, schema: UserSchema },
      { name: Institution.name, schema: InstitutionSchema },
      { name: Timesheet.name, schema: TimesheetSchema },
      { name: SystemConfig.name, schema: SystemConfigSchema },
    ]),
  ],
  controllers: [ShiftController],
  providers: [ShiftService],
  exports: [ShiftService],
})
export class ShiftModule {}
