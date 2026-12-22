import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Timesheet,
  TimesheetSchema,
} from '../timesheet/schemas/timesheet.schema';
import {
  Shift,
  ShiftSchema,
} from '../shift/schemas/shift.schema';
import {
  Institution,
  InstitutionSchema,
} from '../auth/institution/schemas/institution.schema';
import { TimesheetController } from './timesheet.controller';
import { TimesheetService } from './timesheet.service';
import { PaymentModule } from '../payment/payment.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Timesheet.name, schema: TimesheetSchema },
      { name: Shift.name, schema: ShiftSchema },
      { name: Institution.name, schema: InstitutionSchema },
    ]),
    PaymentModule,
  ],
  controllers: [TimesheetController],
  providers: [TimesheetService],
})
export class TimesheetModule {}
