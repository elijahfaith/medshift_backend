import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Report,
  ReportSchema,
} from '../report/schemas/report.schema';
import {
  Shift,
  ShiftSchema,
} from '../shift/schemas/shift.schema';
import {
  User,
  UserSchema,
} from '../auth/user/schemas/user.schema';
import {
  Institution,
  InstitutionSchema,
} from '../auth/institution/schemas/institution.schema';
import { ReportController } from './report.controller';
import { ReportService } from './report.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Report.name, schema: ReportSchema },
      { name: Shift.name, schema: ShiftSchema },
      { name: User.name, schema: UserSchema },
      { name: Institution.name, schema: InstitutionSchema },
    ]),
  ],
  controllers: [ReportController],
  providers: [ReportService],
})
export class ReportModule {}
