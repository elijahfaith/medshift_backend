import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as crypto from 'crypto';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from '../auth/user/schemas/user.schema';
import { appUrl } from '../common/config/env';
import { paginate, PaginationQueryDto } from '../common/dto/pagination.dto';
import { NotificationService } from '../notification/notification.service';
import { PaymentService } from './payment.service';
import {
  ListingPayment,
  ListingPaymentDocument,
} from './schemas/listing-payment.schema';

/** Collects the one-time registration fee. The admin sets the price; Paystack takes the card. */
@Injectable()
export class PaystackService {
  private readonly logger = new Logger(PaystackService.name);
  private readonly baseUrl =
    process.env.PAYSTACK_BASE_URL || 'https://api.paystack.co';

  constructor(
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    @InjectModel(ListingPayment.name)
    private readonly fees: Model<ListingPaymentDocument>,
    private readonly payments: PaymentService,
    private readonly notifications: NotificationService,
  ) {}

  private get secretKey(): string {
    const key = process.env.PAYSTACK_SECRET_KEY;
    if (!key) {
      throw new ServiceUnavailableException('Payments are not configured yet.');
    }
    return key;
  }

  private async paystack(path: string, body?: unknown): Promise<any> {
    const secretKey = this.secretKey;
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }).catch(() => null);
    const parsed: any = await response?.json().catch(() => null);
    if (!parsed) {
      throw new ServiceUnavailableException(
        'Paystack could not be reached. Please try again.',
      );
    }
    if (!parsed.status) {
      this.logger.warn(`Paystack rejected ${path}: ${parsed.message}`);
      throw new BadRequestException(parsed.message || 'Paystack error');
    }
    return parsed.data;
  }

  async getRegistrationFee() {
    const { registrationFeeAmount } = await this.payments.getSettings();
    return {
      feeInNaira: registrationFeeAmount,
      feeInKobo: registrationFeeAmount * 100,
      publicKey: process.env.PAYSTACK_PUBLIC_KEY || '',
    };
  }

  async initialize(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new BadRequestException('User not found');
    if (user.hasPaidRegistrationFee) {
      throw new BadRequestException(
        'You have already paid the registration fee.',
      );
    }
    const { feeInKobo, feeInNaira } = await this.getRegistrationFee();
    const reference = `listing_${userId}_${Date.now()}`;
    const callbackUrl = `${appUrl()}/payment/callback`;
    const data = await this.paystack('/transaction/initialize', {
      email: user.email,
      amount: feeInKobo,
      reference,
      currency: 'NGN',
      metadata: { userId, purpose: 'listing_fee' },
      callback_url: callbackUrl,
    });
    // Keep the price they were quoted, so an admin changing the fee mid-payment is harmless.
    await this.fees.create({
      userId: user._id,
      reference,
      amountKobo: feeInKobo,
    });
    return {
      authorizationUrl: data.authorization_url,
      accessCode: data.access_code,
      reference,
      amountNaira: feeInNaira,
      callbackUrl,
    };
  }

  async verify(userId: string, reference: string) {
    const payment = await this.fees.findOne({ reference });
    if (!payment || String(payment.userId) !== userId) {
      throw new ForbiddenException('This payment does not belong to you.');
    }
    if (payment.status !== 'Success') {
      const data = await this.paystack(
        `/transaction/verify/${encodeURIComponent(reference)}`,
      );
      if (!(await this.settle(data))) {
        return { success: false, message: 'Payment was not successful.' };
      }
    }
    return {
      success: true,
      message: 'Payment verified. You can now apply for jobs.',
    };
  }

  /** Applies a Paystack transaction once. Shared by the app's check and the webhook. */
  private async settle(data: any): Promise<boolean> {
    const payment = await this.fees.findOne({
      reference: String(data?.reference ?? ''),
    });
    if (!payment) return false;
    if (data.status !== 'success') {
      if (data.status === 'failed') {
        await this.fees.updateOne(
          { _id: payment._id, status: 'Pending' },
          { status: 'Failed' },
        );
      }
      return false;
    }
    if (data.currency !== 'NGN' || data.amount < payment.amountKobo) {
      this.logger.error(`Amount mismatch on ${payment.reference}`);
      return false;
    }
    const paidAt = data.paid_at ? new Date(data.paid_at) : new Date();
    const first = await this.fees.updateOne(
      { _id: payment._id, status: { $ne: 'Success' } },
      { status: 'Success', channel: data.channel, paidAt },
    );
    // Always applied, so a crash between the two writes heals on the next check.
    await this.users.updateOne(
      { _id: payment.userId },
      {
        isListed: true,
        hasPaidRegistrationFee: true,
        registrationFeePaidAt: paidAt,
      },
    );
    if (first.modifiedCount) {
      await this.notifications.notify(
        'user',
        payment.userId,
        'Registration complete',
        'Your registration fee was received. You can now apply for locum shifts and jobs.',
        'jobs',
      );
    }
    return true;
  }

  async handleWebhook(signature: string | undefined, rawBody?: Buffer) {
    if (!rawBody) throw new BadRequestException('Missing body');
    const expected = crypto
      .createHmac('sha512', this.secretKey)
      .update(rawBody)
      .digest();
    const actual = Buffer.from(signature ?? '', 'hex');
    if (
      actual.length !== expected.length ||
      !crypto.timingSafeEqual(actual, expected)
    ) {
      throw new BadRequestException('Invalid webhook signature');
    }
    const event = JSON.parse(rawBody.toString());
    if (event.event === 'charge.success') await this.settle(event.data);
  }

  listFees(query: PaginationQueryDto, userId?: string) {
    const filter = userId ? { userId: new Types.ObjectId(userId) } : {};
    return paginate(
      query,
      (skip, limit) =>
        this.fees
          .find(filter)
          .populate('userId', 'firstName lastName email profession profilePictureUrl')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .exec(),
      () => this.fees.countDocuments(filter).exec(),
    );
  }
}
