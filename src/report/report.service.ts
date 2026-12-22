import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomInt } from 'crypto';
import { Model, Types } from 'mongoose';
import { assertSelfOrAdmin } from '../auth/guards/auth.decorator';
import type { Actor } from '../auth/guards/auth.decorator';
import {
  Institution,
  InstitutionDocument,
} from '../auth/institution/schemas/institution.schema';
import { User, UserDocument } from '../auth/user/schemas/user.schema';
import { NotificationService } from '../notification/notification.service';
import { Shift, ShiftDocument } from '../shift/schemas/shift.schema';
import { CreateReportDto, UpdateReportDto } from './dto/report.dto';
import { Report, ReportDocument } from './schemas/report.schema';

@Injectable()
export class ReportService {
  constructor(
    @InjectModel(Report.name) private readonly reports: Model<ReportDocument>,
    @InjectModel(Shift.name) private readonly shifts: Model<ShiftDocument>,
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    @InjectModel(Institution.name)
    private readonly institutions: Model<InstitutionDocument>,
    private readonly notifications: NotificationService,
  ) {}

  async createReport(actor: Actor, dto: CreateReportDto) {
    let hospitalName: string;
    let reporterName: string;
    if (actor.role === 'institution') {
      const facility = await this.institutions.findById(actor.userId);
      hospitalName = reporterName = facility?.name ?? 'Facility';
    } else {
      if (!dto.shiftId) throw new BadRequestException('Choose the job to report.');
      const [user, shift] = await Promise.all([
        this.users.findById(actor.userId),
        this.shifts
          .findById(dto.shiftId)
          .populate<{ organizationId: { name: string } }>('organizationId', 'name'),
      ]);
      if (!shift) throw new NotFoundException('Job not found');
      reporterName = `${user?.firstName} ${user?.lastName}`;
      hospitalName = shift.organizationId?.name ?? 'Facility';
    }
    const report = await this.reports.create({
      reporterId: new Types.ObjectId(actor.userId),
      reporterRole: actor.role,
      reporterName,
      hospitalName,
      shiftId: dto.shiftId ? new Types.ObjectId(dto.shiftId) : undefined,
      reason: dto.reason.trim(),
      comment: dto.comment?.trim(),
      ticketNumber: `REP-${Date.now().toString(36).toUpperCase()}-${randomInt(1000, 10000)}`,
    });
    await this.notifications.notify(
      'admin',
      null,
      actor.role === 'institution' ? 'Support ticket' : 'Job reported',
      `${reporterName}: ${report.reason}`,
      'reports',
    );
    return report;
  }

  async getReportsByUser(actor: Actor, userId: string) {
    assertSelfOrAdmin(actor, userId);
    return this.reports
      .find({ reporterId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .exec();
  }

  getAll() {
    return this.reports
      .find()
      .populate('shiftId', 'position department status')
      .sort({ createdAt: -1 })
      .limit(500)
      .exec();
  }

  async update(id: string, dto: UpdateReportDto) {
    const report = await this.reports.findByIdAndUpdate(id, dto, {
      returnDocument: 'after',
    });
    if (!report) throw new NotFoundException('Report not found');
    await this.notifications.notify(
      report.reporterRole as 'user' | 'institution',
      report.reporterId,
      `Report ${report.ticketNumber} updated`,
      `Status: ${report.status}. ${dto.adminNotes ?? ''}`.trim(),
      'reports',
    );
    return report;
  }
}
