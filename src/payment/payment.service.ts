import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { assertSelfOrAdmin } from '../auth/guards/auth.decorator';
import type { Actor } from '../auth/guards/auth.decorator';
import { User, UserDocument } from '../auth/user/schemas/user.schema';
import { paginate, PaginationQueryDto } from '../common/dto/pagination.dto';
import { NotificationService } from '../notification/notification.service';
import type { ShiftDocument } from '../shift/schemas/shift.schema';
import {
  Timesheet,
  TimesheetDocument,
} from '../timesheet/schemas/timesheet.schema';
import { WalletService } from '../wallet/wallet.service';
import { UpdatePaymentStatusDto, UpdateSettingsDto } from './dto/payment.dto';
import { SystemConfig, SystemConfigDocument } from './schemas/config.schema';
import { EscrowPayment, EscrowPaymentDocument } from './schemas/payment.schema';

/** Payouts owed to professionals: opened by an approved timesheet, settled by an admin. */
@Injectable()
export class PaymentService {
  constructor(
    @InjectModel(EscrowPayment.name)
    private readonly payouts: Model<EscrowPaymentDocument>,
    @InjectModel(SystemConfig.name)
    private readonly config: Model<SystemConfigDocument>,
    @InjectModel(Timesheet.name)
    private readonly timesheets: Model<TimesheetDocument>,
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    private readonly wallets: WalletService,
    private readonly notifications: NotificationService,
  ) {}

  async getSettings(): Promise<SystemConfigDocument> {
    return this.config.findOneAndUpdate(
      { configId: 'default' },
      { $setOnInsert: { configId: 'default' } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    ) as Promise<SystemConfigDocument>;
  }

  async updateSettings(dto: UpdateSettingsDto) {
    await this.getSettings();
    return this.config.findOneAndUpdate({ configId: 'default' }, dto, {
      returnDocument: 'after',
    });
  }

  async openPayout(timesheet: TimesheetDocument, shift: ShiftDocument) {
    await this.users.updateOne(
      { _id: timesheet.professionalId },
      { $inc: { shiftsCompleted: 1 } },
    );
    const amount = timesheet.calculatedEarnings;
    if (amount <= 0) return; // Full-time salaries are paid by the facility directly.
    const { platformCommissionPercent } = await this.getSettings();
    await this.payouts.create({
      timesheetId: timesheet._id,
      institutionId: shift.organizationId,
      professionalId: timesheet.professionalId,
      shiftId: shift._id,
      amount,
      platformFee: Math.round((amount * platformCommissionPercent) / 100),
    });
    await this.wallets.addPending(timesheet.professionalId, amount);
    await this.notifications.notify(
      'admin',
      null,
      'Payout awaiting release',
      `₦${amount.toLocaleString()} for ${shift.position}.`,
      'payments',
    );
  }

  private details() {
    return [
      { path: 'professionalId', select: 'firstName lastName email profilePictureUrl' },
      { path: 'institutionId', select: 'name logoUrl' },
      { path: 'shiftId', select: 'position department startTime hourlyRate' },
      { path: 'timesheetId', select: 'approvedHours clockInTime clockOutTime' },
    ];
  }

  private list(filter: any, query: PaginationQueryDto) {
    return paginate(
      query,
      (skip, limit) =>
        this.payouts
          .find(filter)
          .populate(this.details())
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .exec(),
      () => this.payouts.countDocuments(filter).exec(),
    );
  }

  getAll(query: PaginationQueryDto) {
    return this.list({}, query);
  }

  async getForInstitution(
    actor: Actor,
    institutionId: string,
    query: PaginationQueryDto,
  ) {
    assertSelfOrAdmin(actor, institutionId);
    const institution = new Types.ObjectId(institutionId);
    const [page, totals] = await Promise.all([
      this.list({ institutionId: institution }, query),
      this.payouts.aggregate([
        { $match: { institutionId: institution } },
        {
          $group: {
            _id: '$status',
            amount: { $sum: '$amount' },
            fees: { $sum: '$platformFee' },
          },
        },
      ]),
    ]);
    return {
      ...page,
      totals: Object.fromEntries(
        totals.map((t) => [t._id, { amount: t.amount, fees: t.fees }]),
      ),
    };
  }

  async getById(id: string) {
    const payout = await this.payouts.findById(id).populate(this.details());
    if (!payout) throw new NotFoundException('Payment not found');
    return payout;
  }

  async updateStatus(id: string, dto: UpdatePaymentStatusDto) {
    const payout = await this.payouts.findOneAndUpdate(
      {
        _id: id,
        status: {
          $in:
            dto.status === 'Processing'
              ? ['PendingAdminApproval']
              : ['PendingAdminApproval', 'Processing'],
        },
      },
      {
        status: dto.status,
        ...(dto.adminNotes && { adminNotes: dto.adminNotes }),
        ...(dto.reference && { paystackReference: dto.reference }),
        ...(dto.status !== 'Processing' && { processedAt: new Date() }),
      },
      { returnDocument: 'after' },
    );
    if (!payout) {
      throw new BadRequestException(
        'This payout does not exist or has already been settled.',
      );
    }
    if (dto.status === 'Processing') return payout;

    const paid = dto.status === 'Paid';
    await this.wallets.settlePending(
      payout.professionalId,
      payout.amount,
      paid,
      'Shift payment',
    );
    await this.timesheets.updateOne(
      { _id: payout.timesheetId },
      { status: paid ? 'Paid' : 'Rejected' },
    );
    await this.notifications.notify(
      'user',
      payout.professionalId,
      paid ? 'Payment received' : 'Payment declined',
      paid
        ? `₦${payout.amount.toLocaleString()} is now available in your wallet.`
        : `A payment of ₦${payout.amount.toLocaleString()} was declined. ${dto.adminNotes ?? ''}`.trim(),
      'wallet',
    );
    return payout;
  }
}
