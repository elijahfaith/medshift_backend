import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { Model, Types } from 'mongoose';
import { setting } from '../../common/config/env';
import { ChangePasswordDto } from '../../common/dto/password.dto';
import { OtpService } from '../../common/otp/otp.service';
import { NotificationService } from '../../notification/notification.service';
import {
  ListingPayment,
  ListingPaymentDocument,
} from '../../payment/schemas/listing-payment.schema';
import {
  EscrowPayment,
  EscrowPaymentDocument,
} from '../../payment/schemas/payment.schema';
import { Report, ReportDocument } from '../../report/schemas/report.schema';
import { Review, ReviewDocument } from '../../review/schemas/review.schema';
import {
  ShiftApplicant,
  ShiftApplicantDocument,
} from '../../shift/schemas/shift-applicant.schema';
import { Shift, ShiftDocument } from '../../shift/schemas/shift.schema';
import { ShiftService } from '../../shift/shift.service';
import {
  Timesheet,
  TimesheetDocument,
} from '../../timesheet/schemas/timesheet.schema';
import {
  VerificationRequest,
  VerificationRequestDocument,
} from '../../verification/schemas/verification-request.schema';
import { Institution, InstitutionDocument } from '../institution/schemas/institution.schema';
import { LoginDto, VerifyOtpDto } from '../user/dto/user.dto';
import { User, UserDocument } from '../user/schemas/user.schema';
import {
  AdminChangePasswordDto,
  AdminForgotPasswordDto,
  AdminRegisterDto,
  AdminResetPasswordDto,
  AdminVerifyResetDto,
  CreateAdminDto,
  UpdateInstitutionStatusDto,
} from './dto/admin.dto';
import { Admin, AdminDocument } from './schemas/admin.schema';

const CHART_WEEKS = 8;

@Injectable()
export class AdminAuthService {
  private readonly logger = new Logger(AdminAuthService.name);

  constructor(
    @InjectModel(Admin.name) private readonly admins: Model<AdminDocument>,
    @InjectModel(Institution.name)
    private readonly institutions: Model<InstitutionDocument>,
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    @InjectModel(Shift.name) private readonly shifts: Model<ShiftDocument>,
    @InjectModel(ShiftApplicant.name)
    private readonly applicants: Model<ShiftApplicantDocument>,
    @InjectModel(Timesheet.name)
    private readonly timesheets: Model<TimesheetDocument>,
    @InjectModel(EscrowPayment.name)
    private readonly payouts: Model<EscrowPaymentDocument>,
    @InjectModel(ListingPayment.name)
    private readonly fees: Model<ListingPaymentDocument>,
    @InjectModel(Review.name) private readonly reviews: Model<ReviewDocument>,
    @InjectModel(Report.name) private readonly reports: Model<ReportDocument>,
    @InjectModel(VerificationRequest.name)
    private readonly verifications: Model<VerificationRequestDocument>,
    private readonly jwt: JwtService,
    private readonly otp: OtpService,
    private readonly notifications: NotificationService,
    private readonly shiftService: ShiftService,
  ) {}

  // ---- Accounts ----

  private summary(admin: AdminDocument) {
    return {
      UserId: admin._id,
      Email: admin.email,
      FirstName: admin.firstName,
      LastName: admin.lastName,
      Status: admin.status,
    };
  }

  private session(admin: AdminDocument) {
    return {
      Token: this.jwt.sign({ sub: admin._id, email: admin.email, role: 'admin' }),
      ...this.summary(admin),
    };
  }

  private assertPortalSecret(given: string) {
    const secret = setting('PORTAL_SECRET');
    const digest = (value: string) =>
      crypto.createHash('sha256').update(value).digest();
    if (!secret) {
      this.logger.error('PORTAL_SECRET is not set, so admin sign-up and password reset are closed.');
    }
    if (!secret || !crypto.timingSafeEqual(digest(secret), digest(given.trim()))) {
      throw new ForbiddenException('The portal secret is not correct.');
    }
  }

  async register(dto: AdminRegisterDto) {
    this.assertPortalSecret(dto.portalSecret);
    const admin = await this.createAdmin(dto);
    // So the other admins notice if someone they do not know gets in.
    await this.notifications.notify(
      'admin',
      null,
      'New admin',
      `${admin.FirstName} ${admin.LastName} (${admin.Email}) created an admin account.`,
      'admins',
    );
    return admin;
  }

  async createAdmin(dto: CreateAdminDto) {
    if (await this.admins.exists({ email: dto.email })) {
      throw new BadRequestException('Email is already taken.');
    }
    const admin = await this.admins.create({
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email,
      phoneNumber: dto.phone,
      passwordHash: await bcrypt.hash(dto.password, 10),
      status: 'Active',
    });
    return this.summary(admin);
  }

  async listAdmins() {
    return this.admins
      .find()
      .select('firstName lastName email status createdAt')
      .sort({ createdAt: 1 })
      .exec();
  }

  /** Asks for an emailed code after the password whenever codes can be delivered. */
  async login(dto: LoginDto) {
    const admin = await this.admins.findOne({ email: dto.email });
    if (!admin || !(await bcrypt.compare(dto.password, admin.passwordHash))) {
      throw new UnauthorizedException('Invalid credentials.');
    }
    if (['Suspended', 'Deactivated'].includes(admin.status)) {
      throw new UnauthorizedException('Account is suspended or deactivated.');
    }
    if (!this.otp.canDeliver) return this.session(admin);
    const code = await this.otp.issue(admin, 'sign-in');
    return {
      ...this.summary(admin),
      MfaRequired: true,
      ...(code && { OTP: code }),
    };
  }

  async verifyOtp(dto: VerifyOtpDto) {
    const admin = await this.admins.findOne({ email: dto.email });
    await this.otp.consume(admin, dto.otp, 'sign-in');
    await admin!.save();
    return this.session(admin!);
  }

  async forgotPassword({ email, portalSecret }: AdminForgotPasswordDto) {
    this.assertPortalSecret(portalSecret);
    const admin = await this.admins.findOne({ email });
    const code = admin
      ? await this.otp.issue(admin, 'reset')
      : undefined;
    return {
      message: 'If the account exists, a code has been sent to its email.',
      ...(code && { OTP: code }),
    };
  }

  async verifyResetCode(dto: AdminVerifyResetDto) {
    this.assertPortalSecret(dto.portalSecret);
    const admin = await this.admins.findOne({ email: dto.email });
    return this.otp.grantReset(admin, dto.otp);
  }

  async resetPassword(dto: AdminResetPasswordDto) {
    this.assertPortalSecret(dto.portalSecret);
    const admin = await this.admins.findOne({ email: dto.email });
    this.otp.consumeReset(admin, dto.resetToken);
    admin!.passwordHash = await bcrypt.hash(dto.newPassword, 10);
    admin!.passwordChangedAt = new Date();
    await admin!.save();
    return { message: 'Password reset successfully' };
  }

  private async withPassword(id: string, currentPassword: string) {
    const admin = await this.admins.findById(id);
    if (
      !admin ||
      !(await bcrypt.compare(currentPassword, admin.passwordHash))
    ) {
      throw new BadRequestException('Your current password is incorrect.');
    }
    return admin;
  }

  async sendChangePasswordCode(id: string, dto: ChangePasswordDto) {
    const admin = await this.withPassword(id, dto.currentPassword);
    const code = await this.otp.issue(admin, 'change-password');
    return {
      message: 'A code has been sent to your email.',
      ...(code && { OTP: code }),
    };
  }

  async changePassword(id: string, dto: AdminChangePasswordDto) {
    const admin = await this.withPassword(id, dto.currentPassword);
    await this.otp.consume(admin, dto.otp, 'change-password');
    admin.passwordHash = await bcrypt.hash(dto.newPassword, 10);
    admin.passwordChangedAt = new Date();
    await admin.save();
    // Every other device is signed out. This one carries on with the new token.
    return {
      message: 'Password changed successfully',
      Token: this.session(admin).Token,
    };
  }

  // ---- Platform ----

  async getDashboardOverview() {
    const since = new Date(Date.now() - CHART_WEEKS * 7 * 86_400_000);
    const sum = (model: Model<any>, match: any, field: string) =>
      model
        .aggregate([
          { $match: match },
          { $group: { _id: null, total: { $sum: `$${field}` } } },
        ])
        .then((r) => r[0]?.total ?? 0);
    const weekly = (model: Model<any>, match: any, dateField: string, value: any) =>
      model.aggregate([
        { $match: { ...match, [dateField]: { $gte: since } } },
        {
          $group: {
            _id: {
              $dateTrunc: {
                date: `$${dateField}`,
                unit: 'week',
                startOfWeek: 'monday',
              },
            },
            total: { $sum: value },
          },
        },
        { $sort: { _id: 1 } },
      ]);

    const [
      totalProfessionals,
      activeProfessionals,
      paidProfessionals,
      pendingLicences,
      activeInstitutions,
      pendingInstitutions,
      totalInstitutions,
      openReports,
      pendingPayoutAmount,
      paidOutAmount,
      registrationRevenueKobo,
      feesByWeek,
      jobsByWeek,
      fillByProfession,
      shiftsByStatus,
    ] = await Promise.all([
      this.users.countDocuments({ status: { $ne: 'Deactivated' } }),
      this.users.countDocuments({ status: 'Active' }),
      this.users.countDocuments({ hasPaidRegistrationFee: true }),
      this.users.countDocuments({ licenseStatus: 'Pending' }),
      this.institutions.countDocuments({
        status: 'Active',
        managedByAdmin: { $ne: true },
      }),
      this.institutions.countDocuments({ status: 'UnderReview' }),
      this.institutions.countDocuments({ managedByAdmin: { $ne: true } }),
      this.reports.countDocuments({ status: { $in: ['Open', 'In Review'] } }),
      sum(
        this.payouts,
        { status: { $in: ['PendingAdminApproval', 'Processing'] } },
        'amount',
      ),
      sum(this.payouts, { status: 'Paid' }, 'amount'),
      sum(this.fees, { status: 'Success' }, 'amountKobo'),
      weekly(this.fees, { status: 'Success' }, 'paidAt', {
        $divide: ['$amountKobo', 100],
      }),
      weekly(this.shifts, {}, 'createdAt', 1),
      this.shifts.aggregate([
        { $match: { status: { $nin: ['Draft', 'PendingApproval'] } } },
        {
          $group: {
            _id: '$position',
            posted: { $sum: 1 },
            filled: {
              $sum: { $cond: [{ $in: ['$status', ['Filled', 'Completed']] }, 1, 0] },
            },
          },
        },
        { $sort: { posted: -1 } },
        { $limit: 6 },
      ]),
      this.shifts.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    ]);

    return {
      totalProfessionals,
      activeProfessionals,
      paidProfessionals,
      pendingLicences,
      activeInstitutions,
      pendingInstitutions,
      totalInstitutions,
      pendingVerifications: pendingLicences + pendingInstitutions,
      reportedJobsQueue: openReports,
      pendingPayoutAmount,
      paidOutAmount,
      registrationRevenue: registrationRevenueKobo / 100,
      charts: {
        registrationRevenueByWeek: feesByWeek.map((w) => ({
          week: w._id,
          total: w.total,
        })),
        jobsPostedByWeek: jobsByWeek.map((w) => ({ week: w._id, total: w.total })),
        fillByPosition: fillByProfession.map((p) => ({
          position: p._id,
          posted: p.posted,
          filled: p.filled,
        })),
        shiftsByStatus: Object.fromEntries(
          shiftsByStatus.map((s) => [s._id, s.count]),
        ),
      },
    };
  }

  async getAllInstitutions() {
    const [institutions, jobs] = await Promise.all([
      this.institutions.find().sort({ createdAt: -1 }).exec(),
      this.shifts.aggregate([
        {
          $group: {
            _id: '$organizationId',
            total: { $sum: 1 },
            staff: { $addToSet: '$assignedProfessionalId' },
          },
        },
      ]),
    ]);
    const byId = new Map(jobs.map((j) => [String(j._id), j]));
    return institutions.map((inst) => ({
      ...inst.toJSON(),
      jobsPosted: byId.get(String(inst._id))?.total ?? 0,
      staffCount: byId.get(String(inst._id))?.staff.length ?? 0,
    }));
  }

  /** Facility profile with every job it has offered and everyone who works there. */
  async getInstitutionDetail(id: string) {
    const institution = await this.institutions.findById(id);
    if (!institution) throw new NotFoundException('Institution not found');
    const oid = new Types.ObjectId(id);
    const [jobs, staff, payouts, reviews] = await Promise.all([
      this.shiftService.jobsForInstitution(id),
      this.shiftService.staffForInstitution(id),
      this.payouts.aggregate([
        { $match: { institutionId: oid } },
        { $group: { _id: '$status', total: { $sum: '$amount' } } },
      ]),
      this.reviews.find({ revieweeId: oid }).sort({ createdAt: -1 }).limit(20),
    ]);
    return {
      institution,
      jobs,
      staff,
      payouts: Object.fromEntries(payouts.map((p) => [p._id, p.total])),
      reviews,
    };
  }

  async updateInstitutionStatus(id: string, dto: UpdateInstitutionStatusDto) {
    const inst = await this.institutions.findByIdAndUpdate(
      id,
      {
        status: dto.status,
        isVerified: dto.status === 'Active',
        reviewNotes: dto.notes ?? '',
      },
      { returnDocument: 'after' },
    );
    if (!inst) throw new NotFoundException('Institution not found');

    if (dto.status === 'Active') {
      await this.shiftService.publishWaitingJobs(id);
      await this.notifications.notify(
        'institution',
        id,
        'Facility verified',
        'Your facility is verified. Jobs you prepared are now live.',
        'verification',
      );
    } else {
      // Stop taking applications until the facility is back in good standing.
      await this.shifts.updateMany(
        { organizationId: new Types.ObjectId(id), status: 'Open' },
        { status: 'PendingApproval' },
      );
      await this.notifications.notify(
        'institution',
        id,
        dto.status === 'Rejected' ? 'Verification declined' : 'Account suspended',
        dto.notes || 'Please contact MedShift support for details.',
        'verification',
      );
    }
    return inst;
  }

  async getAllUsers() {
    return this.users.find().sort({ createdAt: -1 }).exec();
  }

  async getUserDetail(id: string) {
    const user = await this.users.findById(id);
    if (!user) throw new NotFoundException('User not found');
    const oid = new Types.ObjectId(id);
    const org = {
      path: 'shiftId',
      select: '-accessCode -qrCodeData',
      populate: { path: 'organizationId', select: 'name address logoUrl' },
    };
    const [applications, timesheets, verification, feePayments, reviews] =
      await Promise.all([
        this.applicants.find({ professionalId: oid }).populate(org).sort({ createdAt: -1 }),
        this.timesheets.find({ professionalId: oid }).populate(org).sort({ createdAt: -1 }),
        this.verifications
          .find({ professionalId: oid })
          .populate('licensingCouncilId')
          .sort({ createdAt: -1 }),
        this.fees.find({ userId: oid }).sort({ createdAt: -1 }),
        this.reviews.find({ revieweeId: oid }).sort({ createdAt: -1 }).limit(20),
      ]);
    return { user, applications, timesheets, verification, feePayments, reviews };
  }

  async updateUserVerification(id: string, isVerified: boolean) {
    const user = await this.users.findByIdAndUpdate(
      id,
      { isVerified, licenseStatus: isVerified ? 'Approved' : 'Rejected' },
      { returnDocument: 'after' },
    );
    if (!user) throw new NotFoundException('User not found');
    // A manual decision also settles any request still in the review queue.
    await this.verifications.updateMany(
      { professionalId: user._id, status: 'Pending' } as any,
      { status: isVerified ? 'Approved' : 'Rejected' } as any,
    );
    return user;
  }

  async updateUserStatus(id: string, status: string) {
    const user = await this.users.findOneAndUpdate(
      { _id: id, status: { $nin: ['Deactivated', 'PendingVerification'] } },
      { status },
      { returnDocument: 'after' },
    );
    if (!user) {
      throw new NotFoundException('User not found, or not yet active');
    }
    return user;
  }

  async getAllShifts() {
    const shifts = await this.shifts
      .find()
      .populate(
        'organizationId',
        'name facilityType address logoUrl status rating managedByAdmin',
      )
      .populate(
        'assignedProfessionalId',
        'firstName lastName email phoneNumber profession profilePictureUrl rating',
      )
      .sort({ createdAt: -1 })
      .exec();
    return shifts.map((shift) => {
      const { qrCodeData: _qr, accessCode, ...job } = shift.toJSON() as any;
      // Registered facilities keep their clock-in codes to themselves.
      return job.organizationId?.managedByAdmin ? { ...job, accessCode } : job;
    });
  }

  async approveShift(id: string) {
    const shift = await this.shifts
      .findOneAndUpdate(
        { _id: id, status: { $in: ['Draft', 'PendingApproval'] } },
        { status: 'Open' },
        { returnDocument: 'after' },
      )
      .select('-accessCode -qrCodeData');
    if (!shift) {
      throw new NotFoundException('No job awaiting approval with that id');
    }
    return shift;
  }
}
