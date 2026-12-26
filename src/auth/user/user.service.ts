import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Connection, Model, Types } from 'mongoose';
import { CloudinaryService } from '../../common/cloudinary/cloudinary.service';
import { ChangePasswordDto } from '../../common/dto/password.dto';
import { OtpService } from '../../common/otp/otp.service';
import { NotificationService } from '../../notification/notification.service';
import { PushService } from '../../notification/push.service';
import {
  LoginDto,
  ResetPasswordDto,
  UpdateProfileDto,
  UserRegisterDto,
  VerifyOtpDto,
} from './dto/user.dto';
import { User, UserDocument } from './schemas/user.schema';

@Injectable()
export class UserAuthService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly jwt: JwtService,
    private readonly otp: OtpService,
    private readonly cloudinary: CloudinaryService,
    private readonly notifications: NotificationService,
    private readonly push: PushService,
  ) {}

  private session(user: UserDocument) {
    return {
      Token: this.jwt.sign({ sub: user._id, email: user.email, role: 'user' }),
      ...this.summary(user),
    };
  }

  private summary(user: UserDocument) {
    return {
      UserId: user._id,
      Email: user.email,
      FirstName: user.firstName,
      LastName: user.lastName,
      Status: user.status,
    };
  }

  /** Creates the account and emails a code. A session is only issued once the code is confirmed. */
  async register(dto: UserRegisterDto) {
    this.otp.assertCanDeliver();
    if (await this.users.exists({ email: dto.email })) {
      throw new BadRequestException('Email is already taken.');
    }
    const user = new this.users({
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email,
      phoneNumber: dto.phone,
      passwordHash: await bcrypt.hash(dto.password, 10),
      status: 'PendingVerification',
      profession: dto.profession || 'Registered Nurse',
      specialty: dto.specialty || '',
    });
    try {
      const code = await this.otp.issue(user, 'verify');
      if (dto.fcmToken) {
        // The app sends its token again after sign-in, so this must never block sign-up.
        await this.push.register(user._id, dto.fcmToken).catch(() => undefined);
      }
      return { ...this.summary(user), ...(code && { OTP: code }) };
    } catch (e) {
      // Without its code the account is unusable, so let them sign up again.
      await this.users.deleteOne({ _id: user._id });
      throw e;
    }
  }

  async verifyOtp(dto: VerifyOtpDto) {
    const user = await this.users.findOne({ email: dto.email });
    await this.otp.consume(user, dto.otp, 'verify');
    const isNew = user!.status === 'PendingVerification';
    if (isNew) user!.status = 'Active';
    await user!.save();
    if (isNew) {
      await this.notifications.notify(
        'user',
        user!._id,
        `Welcome to MedShift, ${user!.firstName}`,
        'Your account is ready. Complete your profile and add your licence so facilities can hire you.',
        'welcome',
      );
    }
    return { message: 'Email verified successfully', ...this.session(user!) };
  }

  /** Same reply whether or not the account exists, so emails cannot be enumerated. */
  async sendCode(email: string, purpose: 'reset' | 'verify') {
    const user = await this.users.findOne({ email });
    const eligible =
      user &&
      !['Suspended', 'Deactivated'].includes(user.status) &&
      (purpose === 'reset' || user.status === 'PendingVerification');
    const code = eligible
      ? await this.otp.issue(user, purpose)
      : undefined;
    return {
      message: 'If the account exists, a code has been sent to its email.',
      ...(code && { OTP: code }),
    };
  }

  async verifyResetCode(dto: VerifyOtpDto) {
    const user = await this.users.findOne({ email: dto.email });
    return this.otp.grantReset(user, dto.otp);
  }

  async resetPassword(dto: ResetPasswordDto) {
    const user = await this.users.findOne({ email: dto.email });
    this.otp.consumeReset(user, dto.resetToken);
    user!.passwordHash = await bcrypt.hash(dto.newPassword, 10);
    user!.passwordChangedAt = new Date();
    // Receiving the code proves ownership of the address.
    if (user!.status === 'PendingVerification') user!.status = 'Active';
    await user!.save();
    await this.push.forget(user!._id);
    return { message: 'Password reset successfully' };
  }

  async login(dto: LoginDto) {
    const user = await this.users.findOne({ email: dto.email });
    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid credentials.');
    }
    if (['Suspended', 'Deactivated'].includes(user.status)) {
      throw new UnauthorizedException('Account is suspended or deactivated.');
    }
    if (user.status === 'PendingVerification') {
      const code = await this.otp.issue(user, 'verify');
      return { ...this.summary(user), ...(code && { OTP: code }) };
    }
    return this.session(user);
  }

  private async load(userId: string): Promise<UserDocument> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('User not found');
    return user;
  }

  async getProfile(userId: string) {
    return this.present(await this.load(userId));
  }

  private present(user: UserDocument) {
    const steps = [
      { key: 'photo', label: 'Add a profile photo', done: !!user.profilePictureUrl },
      {
        key: 'details',
        label: 'Complete your professional details',
        done: !!(user.phoneNumber && user.profession && user.specialty && user.city),
      },
      { key: 'cv', label: 'Upload your CV', done: !!user.cvUrl },
      {
        key: 'license',
        label: 'Submit your practising licence',
        done: ['Pending', 'Approved'].includes(user.licenseStatus),
      },
      {
        key: 'fee',
        label: 'Pay the one-time registration fee',
        done: !!user.hasPaidRegistrationFee,
      },
    ];
    return {
      id: user._id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phoneNumber: user.phoneNumber || '',
      profilePictureUrl: user.profilePictureUrl || null,
      cvUrl: user.cvUrl || null,
      bio: user.bio || '',
      city: user.city || '',
      hasPaidRegistrationFee: !!user.hasPaidRegistrationFee,
      registrationFeePaidAt: user.registrationFeePaidAt || null,
      profileCompletion: {
        percent: Math.round(
          (steps.filter((s) => s.done).length / steps.length) * 100,
        ),
        steps,
      },
      professionalDetails: {
        id: user._id,
        profession: user.profession || '',
        specialty: user.specialty || '',
        yearsOfExperience: user.yearsOfExperience || 0,
        licenseNumber: user.licenseNumber || '',
        licensingCouncil: user.licensingCouncil || '',
        licenseStatus: user.licenseStatus || 'NotSubmitted',
        isVerified: user.licenseStatus === 'Approved',
        isListed: !!user.isListed,
        rating: user.rating || 0,
        totalReviews: user.totalReviews || 0,
        shiftsCompleted: user.shiftsCompleted || 0,
      },
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.load(userId);
    const { phone, yearsOfExperience, bio, city, specialty, ...required } = dto;
    for (const [key, value] of Object.entries({ ...required, phoneNumber: phone })) {
      if (typeof value === 'string' && value.trim()) user.set(key, value.trim());
    }
    for (const [key, value] of Object.entries({ bio, city, specialty })) {
      if (value !== undefined) user.set(key, value.trim());
    }
    if (yearsOfExperience !== undefined) {
      user.yearsOfExperience = yearsOfExperience;
    }
    await user.save();
    return this.present(user);
  }

  async setFile(
    userId: string,
    field: 'profilePictureUrl' | 'cvUrl',
    url: string,
  ) {
    const user = await this.load(userId);
    const previous = user[field];
    user[field] = url;
    await user.save();
    if (previous) await this.cloudinary.destroyByUrl(previous);
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.load(userId);
    if (!(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
      throw new BadRequestException('Your current password is incorrect.');
    }
    user.passwordHash = await bcrypt.hash(dto.newPassword, 10);
    user.passwordChangedAt = new Date();
    await user.save();
    await this.push.forget(user._id);
    // Every other device is signed out. This one carries on with the new token.
    return {
      message: 'Password changed successfully',
      Token: this.session(user).Token,
    };
  }

  /** Everything held about the account, for data-access requests. */
  async exportData(userId: string) {
    const id = new Types.ObjectId(userId);
    const all = (name: string, filter: any) =>
      this.connection.collection(name).find(filter).toArray();
    const [applications, timesheets, transactions, withdrawals, reviews, verificationRequests, reports] =
      await Promise.all([
        all('shiftapplicants', { professionalId: id }),
        all('timesheets', { professionalId: id }),
        all('transactions', { userId: id }),
        all('withdrawals', { userId: id }),
        all('reviews', { $or: [{ reviewerId: id }, { revieweeId: id }] }),
        all('verificationrequests', { professionalId: id }),
        all('reports', { reporterId: id }),
      ]);
    return {
      exportedAt: new Date(),
      profile: await this.getProfile(userId),
      applications,
      timesheets,
      transactions,
      withdrawals,
      reviews,
      verificationRequests,
      reports,
    };
  }

  /**
   * Erases personal data. Work and payment records stay, detached from any identity,
   * because facilities and MedShift must keep them for accounting.
   */
  async deleteAccount(userId: string, password: string) {
    const user = await this.load(userId);
    if (!(await bcrypt.compare(password, user.passwordHash))) {
      throw new BadRequestException('Your password is incorrect.');
    }
    const id = user._id as Types.ObjectId;
    const [wallet, openWithdrawal, openTimesheet] = await Promise.all([
      this.connection.collection('wallets').findOne({ userId: id }),
      this.connection
        .collection('withdrawals')
        .findOne({ userId: id, status: 'Processing' }),
      this.connection
        .collection('timesheets')
        .findOne({ professionalId: id, status: 'PendingApproval' }),
    ]);
    if (
      openWithdrawal ||
      openTimesheet ||
      (wallet && (wallet.balance > 0 || wallet.pendingBalance > 0))
    ) {
      throw new BadRequestException(
        'You still have earnings, a withdrawal or a shift being processed. Settle these first so you do not lose money, then delete your account.',
      );
    }

    const requests = await this.connection
      .collection('verificationrequests')
      .find({ professionalId: id })
      .toArray();
    await Promise.all(
      [user.profilePictureUrl, user.cvUrl, ...requests.map((r) => r.documentUrl)].map(
        (url) => this.cloudinary.destroyByUrl(url),
      ),
    );
    await Promise.all([
      this.connection.collection('verificationrequests').deleteMany({ professionalId: id }),
      this.push.forget(id),
      this.connection.collection('notifications').deleteMany({ recipientId: id }),
      this.connection
        .collection('shiftapplicants')
        .deleteMany({ professionalId: id, status: { $ne: 'Hired' } }),
      this.connection.collection('withdrawals').updateMany(
        { userId: id },
        { $set: { accountName: 'Deleted', accountNumber: 'Deleted' } },
      ),
      this.connection
        .collection('reports')
        .updateMany({ reporterId: id }, { $set: { reporterName: 'Deleted user' } }),
      this.users.replaceOne(
        { _id: id },
        {
          email: `deleted-${userId}@deleted.invalid`,
          passwordHash: await bcrypt.hash(`${Math.random()}${Date.now()}`, 10),
          firstName: 'Deleted',
          lastName: 'User',
          status: 'Deactivated',
        } as any,
      ),
    ]);
    return { message: 'Your account and personal data have been deleted.' };
  }
}
