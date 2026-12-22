import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { paginate, PaginationQueryDto } from '../common/dto/pagination.dto';
import { NotificationService } from '../notification/notification.service';
import { UpdateWithdrawalDto, WithdrawDto } from './dto/wallet.dto';
import { Transaction, TransactionDocument } from './schemas/transaction.schema';
import { Wallet, WalletDocument } from './schemas/wallet.schema';
import { Withdrawal, WithdrawalDocument } from './schemas/withdrawal.schema';

@Injectable()
export class WalletService {
  constructor(
    @InjectModel(Wallet.name) private readonly wallets: Model<WalletDocument>,
    @InjectModel(Transaction.name)
    private readonly transactions: Model<TransactionDocument>,
    @InjectModel(Withdrawal.name)
    private readonly withdrawals: Model<WithdrawalDocument>,
    private readonly notifications: NotificationService,
  ) {}

  async getWallet(userId: string) {
    const id = new Types.ObjectId(userId);
    const [wallet, transactions, weeklyEarnings] = await Promise.all([
      this.wallets.findOne({ userId: id }),
      this.transactions.find({ userId: id }).sort({ date: -1 }).limit(30),
      this.earningsThisWeek(id),
    ]);
    return {
      balance: wallet?.balance ?? 0,
      pending: wallet?.pendingBalance ?? 0,
      weeklyEarnings,
      transactions: transactions.map((tx) => ({
        id: String(tx._id),
        title: tx.title,
        amount: `${tx.isIncome ? '' : '-'}₦${tx.amount.toLocaleString('en-NG')}`,
        rawAmount: tx.amount,
        date: tx.date.toISOString(),
        isIncome: tx.isIncome,
        status: tx.status,
      })),
    };
  }

  /** Monday to Sunday, in Nigerian time. */
  private async earningsThisWeek(userId: Types.ObjectId): Promise<number[]> {
    const rows = await this.transactions.aggregate([
      {
        $match: {
          userId,
          isIncome: true,
          date: { $gte: new Date(Date.now() - 7 * 86_400_000) },
          $expr: {
            $eq: [
              { $isoWeek: { date: '$date', timezone: 'Africa/Lagos' } },
              { $isoWeek: { date: '$$NOW', timezone: 'Africa/Lagos' } },
            ],
          },
        },
      },
      {
        $group: {
          _id: { $isoDayOfWeek: { date: '$date', timezone: 'Africa/Lagos' } },
          total: { $sum: '$amount' },
        },
      },
    ]);
    const days = [0, 0, 0, 0, 0, 0, 0];
    for (const row of rows) days[row._id - 1] = row.total;
    return days;
  }

  async addPending(userId: Types.ObjectId, amount: number) {
    await this.wallets.updateOne(
      { userId },
      { $inc: { pendingBalance: amount } },
      { upsert: true },
    );
  }

  /** Moves pending earnings into the balance, or drops them when a payout fails. */
  async settlePending(
    userId: Types.ObjectId,
    amount: number,
    paid: boolean,
    title: string,
  ) {
    await this.wallets.updateOne(
      { userId },
      { $inc: { pendingBalance: -amount, balance: paid ? amount : 0 } },
    );
    if (paid) {
      await this.transactions.create({
        userId,
        title,
        amount,
        date: new Date(),
        isIncome: true,
        status: 'Completed',
      });
    }
  }

  async withdraw(userId: string, dto: WithdrawDto) {
    const id = new Types.ObjectId(userId);
    // Conditional decrement: two simultaneous requests can never overdraw the wallet.
    const debited = await this.wallets.updateOne(
      { userId: id, balance: { $gte: dto.amount } },
      { $inc: { balance: -dto.amount } },
    );
    if (!debited.modifiedCount) {
      throw new BadRequestException('Your available balance is too low.');
    }
    const transaction = await this.transactions.create({
      userId: id,
      title: `Withdrawal to ${dto.bankName}`,
      amount: dto.amount,
      date: new Date(),
      isIncome: false,
      status: 'Processing',
    });
    const withdrawal = await this.withdrawals.create({
      ...dto,
      userId: id,
      transactionId: transaction._id,
    });
    await this.notifications.notify(
      'admin',
      null,
      'Withdrawal requested',
      `₦${dto.amount.toLocaleString()} to ${dto.bankName}.`,
      'payments',
    );
    return withdrawal;
  }

  listWithdrawals(query: PaginationQueryDto) {
    return paginate(
      query,
      (skip, limit) =>
        this.withdrawals
          .find()
          .populate('userId', 'firstName lastName email profilePictureUrl')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .exec(),
      () => this.withdrawals.countDocuments().exec(),
    );
  }

  async updateWithdrawal(id: string, dto: UpdateWithdrawalDto) {
    const withdrawal = await this.withdrawals.findOneAndUpdate(
      { _id: id, status: 'Processing' },
      {
        status: dto.status,
        adminNotes: dto.adminNotes ?? '',
        processedAt: new Date(),
      },
      { returnDocument: 'after' },
    );
    if (!withdrawal) {
      throw new BadRequestException(
        'This withdrawal does not exist or has already been settled.',
      );
    }
    const paid = dto.status === 'Paid';
    if (!paid) {
      await this.wallets.updateOne(
        { userId: withdrawal.userId },
        { $inc: { balance: withdrawal.amount } },
      );
    }
    await this.transactions.updateOne(
      { _id: withdrawal.transactionId },
      { status: paid ? 'Completed' : 'Refunded' },
    );
    await this.notifications.notify(
      'user',
      withdrawal.userId,
      paid ? 'Withdrawal sent' : 'Withdrawal declined',
      paid
        ? `₦${withdrawal.amount.toLocaleString()} was sent to your ${withdrawal.bankName} account.`
        : `₦${withdrawal.amount.toLocaleString()} was returned to your wallet. ${dto.adminNotes ?? ''}`.trim(),
      'wallet',
    );
    return withdrawal;
  }
}
