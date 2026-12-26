import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { Model, Types } from 'mongoose';
import { assertSelfOrAdmin } from '../auth/guards/auth.decorator';
import type { Actor } from '../auth/guards/auth.decorator';
import {
  Institution,
  InstitutionDocument,
} from '../auth/institution/schemas/institution.schema';
import { User, UserDocument } from '../auth/user/schemas/user.schema';
import { paginate, PaginationQueryDto } from '../common/dto/pagination.dto';
import { GeocodingService, hasCoordinates } from '../common/geo/geocoding.service';
import { NotificationService } from '../notification/notification.service';
import {
  SystemConfig,
  SystemConfigDocument,
} from '../payment/schemas/config.schema';
import {
  Timesheet,
  TimesheetDocument,
} from '../timesheet/schemas/timesheet.schema';
import {
  AdminCreateShiftDto,
  CreateShiftDto,
  NearbyShiftQueryDto,
  ShiftQueryDto,
  TypedFacilityDto,
  UpdateShiftDto,
} from './dto/shift.dto';
import {
  ShiftApplicant,
  ShiftApplicantDocument,
} from './schemas/shift-applicant.schema';
import { Shift, ShiftDocument } from './schemas/shift.schema';

/** What a professional may see of a facility. */
export const PUBLIC_FACILITY =
  'name facilityType address lat lng isVerified managedByAdmin status rating totalReviews logoUrl about website hrName hrRole hrPhone hrEmail hrWhatsApp phoneNumber';

/** What a facility may see of a professional. */
export const PUBLIC_PROFESSIONAL =
  'firstName lastName email phoneNumber profession specialty yearsOfExperience bio city rating totalReviews shiftsCompleted profilePictureUrl cvUrl licenseStatus licenseNumber licensingCouncil';

const CLOCK_IN_SECRETS = '-accessCode -qrCodeData';

const REMINDER_CHECK = 5 * 60_000;
const REMIND_BEFORE = 2 * 3_600_000;

@Injectable()
export class ShiftService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ShiftService.name);
  private reminders?: NodeJS.Timeout;

  constructor(
    @InjectModel(Shift.name) private readonly shifts: Model<ShiftDocument>,
    @InjectModel(ShiftApplicant.name)
    private readonly applicants: Model<ShiftApplicantDocument>,
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    @InjectModel(Institution.name)
    private readonly institutions: Model<InstitutionDocument>,
    @InjectModel(Timesheet.name)
    private readonly timesheets: Model<TimesheetDocument>,
    @InjectModel(SystemConfig.name)
    private readonly config: Model<SystemConfigDocument>,
    private readonly notifications: NotificationService,
    private readonly geocoding: GeocodingService,
  ) {}

  onModuleInit() {
    this.reminders = setInterval(() => void this.remindUpcoming(), REMINDER_CHECK);
    this.reminders.unref();
  }

  onModuleDestroy() {
    clearInterval(this.reminders);
  }

  // ---- Alerts ----

  /** Tells every professional about jobs that just went live. Runs behind the request. */
  private async announce(facility: InstitutionDocument) {
    try {
      const fresh = {
        organizationId: facility._id,
        // Jobs from before alerts existed have no value, and are left alone.
        $and: [
          this.liveJobs(),
          { $or: [{ announced: 'none' }, { announced: 'new', isUrgent: true }] },
        ],
      };
      const jobs: ShiftDocument[] = [];
      for (const job of await this.shifts.find(fresh).limit(100)) {
        // Claimed one by one, so two requests at once never alert twice.
        const claimed = await this.shifts.updateOne(
          { _id: job._id, announced: job.announced },
          { announced: job.isUrgent ? 'urgent' : 'new' },
        );
        if (claimed.modifiedCount) jobs.push(job);
      }
      const urgent = jobs.filter((job) => job.isUrgent);
      const others = jobs.filter((job) => !job.isUrgent);
      for (const group of [urgent, others]) {
        if (!group.length) continue;
        const [job] = group;
        const isUrgent = job.isUrgent;
        await this.notifications.pushToProfessionals(
          group.length === 1
            ? {
                title: `${isUrgent ? 'Urgent: ' : 'New job: '}${job.position}`,
                body: `${facility.name}, ${describePay(job)}`,
                data: { type: 'jobs', jobId: String(job._id) },
              }
            : {
                title: `${group.length} ${isUrgent ? 'urgent' : 'new'} jobs`,
                body: `${facility.name} is hiring. See the jobs and their pay.`,
                data: { type: 'jobs' },
              },
        );
      }
    } catch (e) {
      this.logger.error(`Could not announce jobs: ${(e as Error).message}`);
    }
  }

  /** Reminds hired professionals two hours before a locum shift. */
  async remindUpcoming() {
    try {
      const due = {
        status: 'Filled',
        listingType: 'Locum',
        startTime: { $gt: new Date(), $lte: new Date(Date.now() + REMIND_BEFORE) },
        remindedAt: { $exists: false },
      };
      for (;;) {
        const shift = await this.shifts
          .findOneAndUpdate(due, { remindedAt: new Date() })
          .populate<{ organizationId: Institution }>('organizationId', 'name');
        if (!shift) return;
        const already = await this.timesheets.exists({ shiftId: shift._id });
        if (already) continue;
        const time = shift.startTime.toLocaleTimeString('en-NG', {
          timeZone: 'Africa/Lagos',
          hour: 'numeric',
          minute: '2-digit',
        });
        await this.notifications.notify(
          'user',
          shift.assignedProfessionalId,
          'Your shift starts soon',
          `${shift.position} at ${shift.organizationId?.name ?? 'the facility'} starts at ${time}.`,
          'applications',
        );
      }
    } catch (e) {
      this.logger.error(`Could not send reminders: ${(e as Error).message}`);
    }
  }

  // ---- Posting ----

  async createShift(
    institutionId: string,
    dto: CreateShiftDto,
    postedByAdmin = false,
  ) {
    const facility = await this.institutions.findById(institutionId);
    if (!facility) throw new NotFoundException('Institution not found');
    if (!['Active', 'UnderReview'].includes(facility.status)) {
      throw new ForbiddenException(
        postedByAdmin
          ? `${facility.name} cannot have jobs until it finishes signing up and is not suspended.`
          : 'Complete your facility onboarding before posting jobs.',
      );
    }

    const isLocum = dto.listingType === 'Locum';
    const { start, end, estimatedTotal } = scheduleOf(dto);

    const accessCode = crypto.randomInt(100_000, 1_000_000).toString();
    // Jobs from facilities still under review wait, then go live on approval.
    const shift = await this.shifts.create({
      ...dto,
      organizationId: facility._id,
      hourlyRate: isLocum ? dto.hourlyRate : 0,
      monthlySalary: isLocum ? 0 : dto.monthlySalary,
      startTime: start,
      endTime: end,
      estimatedTotal,
      postedByAdmin,
      status: facility.status === 'Active' ? 'Open' : 'PendingApproval',
      location: {
        type: 'Point',
        coordinates: hasCoordinates(facility)
          ? [facility.lng, facility.lat]
          : [0, 0],
      },
      accessCode,
      qrCodeData: `SHIFT-${crypto.randomUUID()}`,
    });
    void this.announce(facility);
    return shift;
  }

  /** A job an admin posts for a facility, registered or typed in. */
  async createForFacility(dto: AdminCreateShiftDto) {
    const { institutionId, facility: typed, ...job } = dto;
    scheduleOf(job); // Before anything is saved, so a wrong time leaves no stray facility.
    const facility = institutionId
      ? await this.institutions.findById(institutionId)
      : await this.managedFacility(typed!);
    if (!facility) throw new NotFoundException('Institution not found');
    const shift = await this.createShift(String(facility._id), job, true);
    if (!facility.managedByAdmin) {
      await this.notifications.notify(
        'institution',
        facility._id,
        'MedShift posted a job for you',
        `${shift.position} (${shift.department}) was added to your jobs. You choose who to hire.`,
        'jobs',
      );
    }
    return { ...shift.toJSON(), onMap: hasCoordinates(facility) };
  }

  /** Reuses the record when an admin types the same facility again. */
  private async managedFacility({
    name,
    address,
    facilityType,
    phone,
  }: TypedFacilityDto) {
    const same = (text: string) => ({
      $regex: `^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
      $options: 'i',
    });
    const known = await this.institutions.findOne({
      name: same(name),
      address: same(address),
    });
    if (known && !known.managedByAdmin) {
      throw new ConflictException(
        `${known.name} is already on MedShift. Choose it from the list instead.`,
      );
    }
    const facility =
      known ??
      new this.institutions({
        name,
        address,
        facilityType,
        email: `unregistered-${crypto.randomUUID()}@medshift.invalid`,
        // Nobody knows this password, so nobody can sign in.
        passwordHash: await bcrypt.hash(crypto.randomUUID(), 10),
        managedByAdmin: true,
        status: 'Active',
      });
    if (phone) facility.phoneNumber = phone;
    if (!hasCoordinates(facility)) {
      const position = await this.findPosition(`${name}, ${address}`, address);
      if (position) Object.assign(facility, position);
    }
    return facility.save();
  }

  private async findPosition(...addresses: string[]) {
    const exact = await this.geocoding.geocode(addresses[0]);
    if (exact) return exact;
    for (const address of addresses) {
      const [place] = await this.geocoding.searchPlaces(address);
      const position = place && (await this.geocoding.placeLocation(place.id));
      if (position) return position;
    }
    return null;
  }

  async publishWaitingJobs(institutionId: string) {
    await this.shifts.updateMany(
      {
        organizationId: new Types.ObjectId(institutionId),
        status: { $in: ['PendingApproval', 'Draft'] },
        $or: [{ listingType: 'FullTime' }, { endTime: { $gte: new Date() } }],
      },
      { status: 'Open' },
    );
    const facility = await this.institutions.findById(institutionId);
    if (facility) void this.announce(facility);
  }

  // ---- Browsing (no payment needed) ----

  private liveJobs(): any {
    return {
      status: 'Open',
      $or: [{ listingType: 'FullTime' }, { endTime: { $gte: new Date() } }],
    };
  }

  async getShifts(query: ShiftQueryDto) {
    const filter = this.liveJobs();
    if (query.type) filter.listingType = query.type;
    if (query.urgent) filter.isUrgent = true;
    if (query.search?.trim()) {
      const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = { $regex: escaped, $options: 'i' };
      const facilities = await this.institutions.distinct('_id', {
        $or: [{ name: pattern }, { address: pattern }],
      });
      filter.$and = [
        {
          $or: [
            { position: pattern },
            { department: pattern },
            { organizationId: { $in: facilities } },
          ],
        },
      ];
    }
    return paginate(
      query,
      (skip, limit) =>
        this.shifts
          .find(filter)
          .select(CLOCK_IN_SECRETS)
          .populate('organizationId', PUBLIC_FACILITY)
          .sort({ isUrgent: -1, createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .exec(),
      () => this.shifts.countDocuments(filter).exec(),
    );
  }

  async getNearbyShifts(query: NearbyShiftQueryDto) {
    const radius = query.radius ?? 50_000;
    const filter = {
      ...this.liveJobs(),
      // [0, 0] marks a facility that has not set its location yet.
      'location.coordinates': { $ne: [0, 0] },
      location: {
        $geoWithin: {
          $centerSphere: [[query.lng, query.lat], radius / 6_371_000],
        },
      },
    };
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const [data, total] = await Promise.all([
      this.shifts.aggregate([
        {
          $geoNear: {
            near: { type: 'Point', coordinates: [query.lng, query.lat] },
            distanceField: 'distanceMeters',
            maxDistance: radius,
            spherical: true,
            query: {
              ...this.liveJobs(),
              'location.coordinates': { $ne: [0, 0] },
            },
          },
        },
        { $skip: (page - 1) * limit },
        { $limit: limit },
        { $project: { accessCode: 0, qrCodeData: 0 } },
      ]),
      this.shifts.countDocuments(filter),
    ]);
    await this.shifts.populate(data, {
      path: 'organizationId',
      select: PUBLIC_FACILITY,
    });
    return { data, total, page, lastPage: Math.ceil(total / limit) };
  }

  async getShiftById(id: string) {
    const shift = await this.shifts
      .findOne({ _id: id, status: { $nin: ['Draft', 'PendingApproval'] } })
      .select(CLOCK_IN_SECRETS)
      .populate('organizationId', PUBLIC_FACILITY);
    if (!shift) throw new NotFoundException('Job not found');
    return shift;
  }

  // ---- Facility view ----

  async jobsForInstitution(institutionId: string, query?: PaginationQueryDto) {
    const filter = { organizationId: new Types.ObjectId(institutionId) };
    const withCounts = async (skip: number, limit: number) => {
      const jobs = await this.shifts
        .find(filter)
        .populate('assignedProfessionalId', PUBLIC_PROFESSIONAL)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit);
      const counts = await this.applicants.aggregate([
        {
          $match: {
            shiftId: { $in: jobs.map((j) => j._id) },
            status: { $ne: 'Withdrawn' },
          },
        },
        { $group: { _id: '$shiftId', count: { $sum: 1 } } },
      ]);
      const byId = new Map(counts.map((c) => [String(c._id), c.count]));
      return jobs.map((job) => ({
        ...job.toJSON(),
        applicantsCount: (byId.get(String(job._id)) as number) ?? 0,
      }));
    };
    if (!query) return withCounts(0, 500);
    return paginate(query, withCounts, () => this.shifts.countDocuments(filter));
  }

  async getShiftsByInstitution(
    actor: Actor,
    institutionId: string,
    query: PaginationQueryDto,
  ) {
    assertSelfOrAdmin(actor, institutionId);
    return this.jobsForInstitution(institutionId, query);
  }

  /** Everyone the facility has hired, with their hours and pay there. */
  async staffForInstitution(institutionId: string) {
    const jobs = await this.shifts
      .find({
        organizationId: new Types.ObjectId(institutionId),
        assignedProfessionalId: { $exists: true },
        status: { $in: ['Filled', 'Completed'] },
      })
      .select('position department listingType status startTime assignedProfessionalId')
      .populate('assignedProfessionalId', PUBLIC_PROFESSIONAL)
      .sort({ startTime: -1 });
    const sheets = await this.timesheets.find({
      shiftId: { $in: jobs.map((j) => j._id) },
    });

    const staff = new Map<string, any>();
    for (const job of jobs) {
      const professional: any = job.assignedProfessionalId;
      if (!professional) continue;
      const key = String(professional._id);
      const entry = staff.get(key) ?? {
        professional,
        employment: 'Locum',
        jobs: [],
        hoursWorked: 0,
        totalEarned: 0,
        onDuty: false,
      };
      if (job.listingType === 'FullTime' && job.status === 'Filled') {
        entry.employment = 'FullTime';
      }
      entry.jobs.push({
        id: job._id,
        position: job.position,
        department: job.department,
        listingType: job.listingType,
        status: job.status,
        startTime: job.startTime,
      });
      for (const sheet of sheets) {
        if (
          String(sheet.shiftId) !== String(job._id) ||
          String(sheet.professionalId) !== key
        ) {
          continue;
        }
        if (!sheet.clockOutTime) entry.onDuty = true;
        if (['Approved', 'Paid'].includes(sheet.status)) {
          entry.hoursWorked += sheet.approvedHours;
          entry.totalEarned += sheet.calculatedEarnings;
        }
      }
      staff.set(key, entry);
    }
    return [...staff.values()];
  }

  async getStaff(actor: Actor, institutionId: string) {
    assertSelfOrAdmin(actor, institutionId);
    return this.staffForInstitution(institutionId);
  }

  private async ownShift(actor: Actor, shiftId: unknown) {
    const shift = await this.shifts.findById(shiftId);
    if (!shift) throw new NotFoundException('Job not found');
    assertSelfOrAdmin(actor, shift.organizationId);
    return shift;
  }

  async updateShift(actor: Actor, id: string, dto: UpdateShiftDto) {
    const shift = await this.ownShift(actor, id);
    const { status, ...details } = dto;
    if (['Completed', 'Cancelled'].includes(shift.status)) {
      throw new BadRequestException(`This job is already ${shift.status.toLowerCase()}.`);
    }
    if (status && status !== shift.status) {
      if (status === 'Open') {
        const facility = await this.institutions.findById(shift.organizationId);
        if (facility?.status !== 'Active') {
          throw new ForbiddenException(
            'Your facility must be verified before jobs can go live.',
          );
        }
        if (!['Draft', 'PendingApproval'].includes(shift.status)) {
          throw new BadRequestException('This job cannot be reopened.');
        }
      }
      if (status === 'Completed' && shift.status !== 'Filled') {
        throw new BadRequestException('Only a filled job can be completed.');
      }
      if (status !== 'Open') {
        const onDuty = await this.timesheets.exists({
          shiftId: shift._id,
          clockOutTime: { $exists: false },
        });
        if (onDuty) {
          throw new BadRequestException(
            'A professional is still clocked in on this job.',
          );
        }
      }
      shift.status = status;
    }
    Object.assign(shift, details);
    await shift.save();
    if (shift.status === 'Open') {
      const facility = await this.institutions.findById(shift.organizationId);
      if (facility) void this.announce(facility);
    }

    if (status === 'Cancelled') {
      const affected = await this.applicants.distinct('professionalId', {
        shiftId: shift._id,
        status: { $in: ['Pending', 'Shortlisted', 'Hired'] },
      });
      await Promise.all(
        affected.map((professionalId) =>
          this.notifications.notify(
            'user',
            professionalId,
            'Job cancelled',
            `${shift.position} (${shift.department}) was cancelled by the facility.`,
            'applications',
          ),
        ),
      );
    }
    return shift;
  }

  // ---- Applications ----

  /** Only professionals who have paid the one-time registration fee can apply. */
  async applyForShift(actor: Actor, shiftId: string) {
    const user = await this.users.findById(actor.userId);
    if (!user) throw new NotFoundException('User not found');
    if (user.status === 'PendingVerification') {
      throw new ForbiddenException('Verify your email address first.');
    }
    if (!user.hasPaidRegistrationFee) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'REGISTRATION_FEE_REQUIRED',
        message:
          'Pay the one-time registration fee to apply for locum shifts and jobs.',
      });
    }
    const shift = await this.shifts.findOne({ _id: shiftId, ...this.liveJobs() });
    if (!shift) {
      throw new BadRequestException('This job is no longer accepting applications.');
    }

    const existing = await this.applicants.findOne({
      shiftId: shift._id,
      professionalId: user._id,
    });
    if (existing && existing.status !== 'Withdrawn') {
      throw new ConflictException('You have already applied for this job.');
    }
    let application: ShiftApplicantDocument;
    if (existing) {
      existing.status = 'Pending';
      application = await existing.save();
    } else {
      try {
        application = await this.applicants.create({
          shiftId: shift._id,
          professionalId: user._id,
          status: 'Pending',
        });
      } catch (e: any) {
        if (e?.code === 11000) {
          throw new ConflictException('You have already applied for this job.');
        }
        throw e;
      }
    }
    await this.notifications.notify(
      'institution',
      shift.organizationId,
      'New applicant',
      `${user.firstName} ${user.lastName} applied for ${shift.position}.`,
      'applications',
    );
    return application;
  }

  async withdrawApplication(actor: Actor, applicationId: string) {
    const application = await this.applicants.findOneAndUpdate(
      {
        _id: applicationId,
        professionalId: new Types.ObjectId(actor.userId),
        status: { $in: ['Pending', 'Shortlisted'] },
      },
      { status: 'Withdrawn' },
      { returnDocument: 'after' },
    );
    if (!application) {
      throw new BadRequestException('This application can no longer be withdrawn.');
    }
    return application;
  }

  async getApplicantsForShift(actor: Actor, shiftId: string) {
    const shift = await this.ownShift(actor, shiftId);
    return this.applicants
      .find({ shiftId: shift._id, status: { $ne: 'Withdrawn' } })
      .populate('professionalId', PUBLIC_PROFESSIONAL)
      .sort({ createdAt: 1 })
      .exec();
  }

  async updateApplication(
    actor: Actor,
    applicationId: string,
    status: 'Shortlisted' | 'Rejected',
  ) {
    const application = await this.applicants.findById(applicationId);
    if (!application) throw new NotFoundException('Application not found');
    const shift = await this.ownShift(actor, application.shiftId);
    if (!['Pending', 'Shortlisted'].includes(application.status)) {
      throw new BadRequestException('This application has already been decided.');
    }
    application.status = status;
    await application.save();
    await this.notifications.notify(
      'user',
      application.professionalId,
      status === 'Shortlisted' ? 'You are shortlisted' : 'Application update',
      status === 'Shortlisted'
        ? `You have been shortlisted for ${shift.position}.`
        : `Your application for ${shift.position} was not successful this time.`,
      'applications',
    );
    return application;
  }

  async hireApplicant(actor: Actor, applicationId: string) {
    const application = await this.applicants.findById(applicationId);
    if (!application) throw new NotFoundException('Application not found');
    const shift = await this.ownShift(actor, application.shiftId);
    if (!['Pending', 'Shortlisted'].includes(application.status)) {
      throw new BadRequestException('This application has already been decided.');
    }
    const [professional, config] = await Promise.all([
      this.users.findById(application.professionalId),
      this.config.findOne({ configId: 'default' }),
    ]);
    if (!professional || professional.status !== 'Active') {
      throw new BadRequestException('This professional is no longer available.');
    }
    if (
      (config?.requireLicenseToHire ?? true) &&
      professional.licenseStatus !== 'Approved'
    ) {
      throw new BadRequestException(
        "MedShift has not approved this professional's licence yet, so they cannot be hired.",
      );
    }

    // The status check makes this safe when two people hire at the same moment.
    const filled = await this.shifts.findOneAndUpdate(
      { _id: shift._id, status: 'Open' },
      { status: 'Filled', assignedProfessionalId: application.professionalId },
    );
    if (!filled) throw new BadRequestException('This job is no longer open.');

    application.status = 'Hired';
    await application.save();
    const others = { shiftId: shift._id, status: { $in: ['Pending', 'Shortlisted'] } };
    const turnedDown = await this.applicants.distinct('professionalId', others);
    await this.applicants.updateMany(others, { status: 'Rejected' });

    await Promise.all([
      this.notifications.notify(
        'user',
        application.professionalId,
        'You are hired!',
        `You have been hired for ${shift.position} (${shift.department}). See My Shifts for details.`,
        'applications',
      ),
      ...turnedDown.map((id) =>
        this.notifications.notify(
          'user',
          id,
          'Position filled',
          `${shift.position} has been filled. New jobs are posted daily.`,
          'applications',
        ),
      ),
    ]);
    return application;
  }

  async applicationsForProfessional(actor: Actor, professionalId: string) {
    assertSelfOrAdmin(actor, professionalId);
    return this.applicants
      .find({
        professionalId: new Types.ObjectId(professionalId),
        status: { $ne: 'Withdrawn' },
      })
      .populate({
        path: 'shiftId',
        select: CLOCK_IN_SECRETS,
        populate: { path: 'organizationId', select: PUBLIC_FACILITY },
      })
      .sort({ createdAt: -1 })
      .exec();
  }
}

function describePay(job: Shift) {
  return job.listingType === 'FullTime'
    ? `₦${job.monthlySalary.toLocaleString()} a month`
    : `₦${job.hourlyRate.toLocaleString()} an hour`;
}

/** Checks the times and works out the pay for the whole shift. */
function scheduleOf(dto: CreateShiftDto) {
  const start = new Date(dto.startTime);
  if (dto.listingType !== 'Locum') {
    return { start, end: undefined, estimatedTotal: 0 };
  }
  const end = new Date(dto.endTime!);
  const hours = (end.getTime() - start.getTime()) / 3_600_000;
  if (hours <= 0 || hours > 72) {
    throw new BadRequestException(
      'A locum shift must end after it starts and last at most 72 hours.',
    );
  }
  if (end < new Date()) {
    throw new BadRequestException('The shift has already ended.');
  }
  return { start, end, estimatedTotal: Math.round(hours * dto.hourlyRate!) };
}
