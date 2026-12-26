import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { assertSelfOrAdmin } from '../auth/guards/auth.decorator';
import type { Actor } from '../auth/guards/auth.decorator';
import {
  Institution,
  InstitutionDocument,
} from '../auth/institution/schemas/institution.schema';
import { paginate, PaginationQueryDto } from '../common/dto/pagination.dto';
import {
  distanceInMeters,
  hasCoordinates,
} from '../common/geo/geocoding.service';
import { NotificationService } from '../notification/notification.service';
import { PaymentService } from '../payment/payment.service';
import { Shift, ShiftDocument } from '../shift/schemas/shift.schema';
import { PUBLIC_FACILITY, PUBLIC_PROFESSIONAL } from '../shift/shift.service';
import {
  ClockOutDto,
  CreateTimesheetDto,
  UpdateTimesheetStatusDto,
} from './dto/timesheet.dto';
import { Timesheet, TimesheetDocument } from './schemas/timesheet.schema';

const ON_SITE_METERS = 500;

@Injectable()
export class TimesheetService {
  constructor(
    @InjectModel(Timesheet.name)
    private readonly timesheets: Model<TimesheetDocument>,
    @InjectModel(Shift.name) private readonly shifts: Model<ShiftDocument>,
    @InjectModel(Institution.name)
    private readonly institutions: Model<InstitutionDocument>,
    private readonly payments: PaymentService,
    private readonly notifications: NotificationService,
  ) {}

  private assertCode(shift: ShiftDocument, code: string) {
    if (![shift.accessCode, shift.qrCodeData].includes(code.trim())) {
      throw new BadRequestException('Invalid access code or QR code.');
    }
  }

  async clockIn(actor: Actor, dto: CreateTimesheetDto) {
    const shift = await this.shifts.findById(dto.shiftId);
    if (!shift || String(shift.assignedProfessionalId) !== actor.userId) {
      throw new NotFoundException('You are not assigned to this shift.');
    }
    if (shift.status !== 'Filled') {
      throw new BadRequestException('This shift is not active.');
    }
    this.assertCode(shift, dto.accessCode);

    const previous = await this.timesheets.findOne({
      shiftId: shift._id,
      professionalId: new Types.ObjectId(actor.userId),
      ...(shift.listingType === 'Locum'
        ? {}
        : { clockOutTime: { $exists: false } }),
    });
    if (previous) {
      throw new BadRequestException('You have already clocked in for this shift.');
    }

    const facility = await this.institutions.findById(shift.organizationId);
    let locationStatus = 'NotCaptured';
    let distance: number | undefined;
    if (
      dto.lat !== undefined &&
      dto.lng !== undefined &&
      facility &&
      hasCoordinates(facility)
    ) {
      distance = Math.round(
        distanceInMeters(
          { lat: dto.lat, lng: dto.lng },
          { lat: facility.lat, lng: facility.lng },
        ),
      );
      locationStatus = distance <= ON_SITE_METERS ? 'Verified' : 'OutOfRange';
    }

    const timesheet = await this.timesheets.create({
      shiftId: shift._id,
      professionalId: new Types.ObjectId(actor.userId),
      clockInTime: new Date(),
      locationStatus,
      clockInDistanceMeters: distance,
    });
    await this.notifications.notify(
      'institution',
      shift.organizationId,
      'Professional clocked in',
      `Your ${shift.position} has started${locationStatus === 'OutOfRange' ? ', but their phone was away from your facility' : ''}.`,
      'attendance',
    );
    await this.notifications.notify(
      'user',
      actor.userId,
      'Shift started',
      `You are clocked in for ${shift.position}${facility ? ` at ${facility.name}` : ''}. Remember to clock out when you finish.`,
      'applications',
    );
    return timesheet;
  }

  async clockOut(actor: Actor, id: string, dto: ClockOutDto) {
    const timesheet = await this.timesheets.findById(id);
    if (!timesheet || String(timesheet.professionalId) !== actor.userId) {
      throw new NotFoundException('Timesheet not found');
    }
    if (timesheet.clockOutTime) {
      throw new BadRequestException('You have already clocked out.');
    }
    const shift = await this.shifts.findById(timesheet.shiftId);
    if (!shift) throw new NotFoundException('Shift not found');
    this.assertCode(shift, dto.accessCode);

    timesheet.clockOutTime = new Date();
    const worked =
      (timesheet.clockOutTime.getTime() - timesheet.clockInTime.getTime()) /
      3_600_000;
    // Forgetting to clock out must not inflate pay. The facility can raise hours on approval.
    const scheduled = shift.endTime
      ? (shift.endTime.getTime() - shift.startTime.getTime()) / 3_600_000
      : 24;
    timesheet.approvedHours = round(Math.min(worked, scheduled));
    timesheet.calculatedEarnings = Math.round(
      timesheet.approvedHours * shift.hourlyRate,
    );
    await timesheet.save();

    if (shift.listingType === 'Locum') {
      shift.status = 'Completed';
      await shift.save();
    }
    await this.notifications.notify(
      'institution',
      shift.organizationId,
      'Timesheet ready for approval',
      `Review ${timesheet.approvedHours} hours for ${shift.position}.`,
      'attendance',
    );
    await this.notifications.notify(
      'user',
      actor.userId,
      'Shift ended',
      `You worked ${timesheet.approvedHours} hours as ${shift.position}. The facility will now review your timesheet.`,
      'applications',
    );
    return timesheet;
  }

  async getByProfessional(
    actor: Actor,
    professionalId: string,
    query: PaginationQueryDto,
  ) {
    assertSelfOrAdmin(actor, professionalId);
    const filter = { professionalId: new Types.ObjectId(professionalId) };
    return paginate(
      query,
      (skip, limit) =>
        this.timesheets
          .find(filter)
          .populate({
            path: 'shiftId',
            select: '-accessCode -qrCodeData',
            populate: { path: 'organizationId', select: PUBLIC_FACILITY },
          })
          .sort({ clockInTime: -1 })
          .skip(skip)
          .limit(limit)
          .exec(),
      () => this.timesheets.countDocuments(filter).exec(),
    );
  }

  async getByInstitution(actor: Actor, institutionId: string) {
    assertSelfOrAdmin(actor, institutionId);
    const shiftIds = await this.shifts.distinct('_id', {
      organizationId: new Types.ObjectId(institutionId),
    });
    return this.timesheets
      .find({ shiftId: { $in: shiftIds } })
      .populate(
        'shiftId',
        'position department listingType hourlyRate startTime endTime status',
      )
      .populate('professionalId', PUBLIC_PROFESSIONAL)
      .sort({ createdAt: -1 })
      .limit(500)
      .exec();
  }

  async updateStatus(actor: Actor, id: string, dto: UpdateTimesheetStatusDto) {
    const existing = await this.timesheets.findById(id);
    const shift = existing && (await this.shifts.findById(existing.shiftId));
    if (!existing || !shift) throw new NotFoundException('Timesheet not found');
    assertSelfOrAdmin(actor, shift.organizationId);
    if (!existing.clockOutTime) {
      throw new BadRequestException('The professional has not clocked out yet.');
    }

    const hours = round(dto.approvedHours ?? existing.approvedHours);
    // Matching on PendingApproval means a double click can never pay twice.
    const timesheet = await this.timesheets.findOneAndUpdate(
      { _id: id, status: 'PendingApproval' },
      {
        status: dto.status,
        approvedHours: hours,
        calculatedEarnings: Math.round(hours * shift.hourlyRate),
      },
      { returnDocument: 'after' },
    );
    if (!timesheet) {
      throw new BadRequestException('This timesheet has already been decided.');
    }

    if (dto.status === 'Approved') {
      await this.payments.openPayout(timesheet, shift);
    }
    await this.notifications.notify(
      'user',
      timesheet.professionalId,
      dto.status === 'Approved' ? 'Timesheet approved' : 'Timesheet declined',
      dto.status === 'Approved'
        ? `${hours} hours for ${shift.position} were approved${timesheet.calculatedEarnings ? `. ₦${timesheet.calculatedEarnings.toLocaleString()} is on its way to your wallet` : ''}.`
        : `The facility declined your timesheet for ${shift.position}. Contact them or report the job if this is wrong.`,
      'wallet',
    );
    return timesheet;
  }
}

function round(hours: number) {
  return Math.round(hours * 100) / 100;
}
