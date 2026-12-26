import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { Connection, Model } from 'mongoose';
import { CloudinaryService } from '../../common/cloudinary/cloudinary.service';
import { ChangePasswordDto } from '../../common/dto/password.dto';
import {
  GeocodingService,
  hasCoordinates,
} from '../../common/geo/geocoding.service';
import { OtpService } from '../../common/otp/otp.service';
import { NotificationService } from '../../notification/notification.service';
import {
  LoginDto,
  ResetPasswordDto,
  VerifyOtpDto,
} from '../user/dto/user.dto';
import {
  InstitutionRegisterDto,
  OnboardInstitutionDto,
  UpdateInstitutionProfileDto,
} from './dto/institution.dto';
import { Institution, InstitutionDocument } from './schemas/institution.schema';

@Injectable()
export class InstitutionAuthService {
  constructor(
    @InjectModel(Institution.name)
    private readonly institutions: Model<InstitutionDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly jwt: JwtService,
    private readonly otp: OtpService,
    private readonly geocoding: GeocodingService,
    private readonly cloudinary: CloudinaryService,
    private readonly notifications: NotificationService,
  ) {}

  private summary(inst: InstitutionDocument) {
    return {
      UserId: inst._id,
      InstitutionId: inst._id,
      Email: inst.email,
      Name: inst.name,
      Status: inst.status,
    };
  }

  private session(inst: InstitutionDocument) {
    return {
      Token: this.jwt.sign({
        sub: inst._id,
        email: inst.email,
        role: 'institution',
      }),
      ...this.summary(inst),
    };
  }

  async register(dto: InstitutionRegisterDto) {
    this.otp.assertCanDeliver();
    if (await this.institutions.exists({ email: dto.email })) {
      throw new BadRequestException('Email is already taken.');
    }
    const contact = `${dto.firstName} ${dto.lastName}`;
    const inst = new this.institutions({
      name: dto.name,
      facilityType: dto.facilityType,
      email: dto.email,
      phoneNumber: dto.phone,
      passwordHash: await bcrypt.hash(dto.password, 10),
      address: 'Pending',
      adminName: contact,
      hrName: contact,
      hrPhone: dto.phone,
      hrEmail: dto.email,
      status: 'PendingVerification',
    });
    try {
      const code = await this.otp.issue(inst, 'verify');
      return { ...this.summary(inst), ...(code && { OTP: code }) };
    } catch (e) {
      // Without its code the account is unusable, so let them sign up again.
      await this.institutions.deleteOne({ _id: inst._id });
      throw e;
    }
  }

  async verifyOtp(dto: VerifyOtpDto) {
    const inst = await this.institutions.findOne({ email: dto.email });
    await this.otp.consume(inst, dto.otp, 'verify');
    if (inst!.status === 'PendingVerification') inst!.status = 'Pending';
    await inst!.save();
    return { message: 'Email verified successfully', ...this.session(inst!) };
  }

  async sendCode(email: string, purpose: 'reset' | 'verify') {
    const inst = await this.institutions.findOne({ email });
    const eligible =
      inst &&
      !['Suspended', 'Deactivated'].includes(inst.status) &&
      (purpose === 'reset' || inst.status === 'PendingVerification');
    const code = eligible
      ? await this.otp.issue(inst, purpose)
      : undefined;
    return {
      message: 'If the account exists, a code has been sent to its email.',
      ...(code && { OTP: code }),
    };
  }

  async verifyResetCode(dto: VerifyOtpDto) {
    const inst = await this.institutions.findOne({ email: dto.email });
    return this.otp.grantReset(inst, dto.otp);
  }

  async resetPassword(dto: ResetPasswordDto) {
    const inst = await this.institutions.findOne({ email: dto.email });
    this.otp.consumeReset(inst, dto.resetToken);
    inst!.passwordHash = await bcrypt.hash(dto.newPassword, 10);
    inst!.passwordChangedAt = new Date();
    if (inst!.status === 'PendingVerification') inst!.status = 'Pending';
    await inst!.save();
    return { message: 'Password reset successfully' };
  }

  async login(dto: LoginDto) {
    const inst = await this.institutions.findOne({ email: dto.email });
    if (!inst || !(await bcrypt.compare(dto.password, inst.passwordHash))) {
      throw new UnauthorizedException('Invalid credentials.');
    }
    if (['Suspended', 'Deactivated'].includes(inst.status)) {
      throw new UnauthorizedException('Account is suspended or deactivated.');
    }
    if (inst.status === 'PendingVerification') {
      const code = await this.otp.issue(inst, 'verify');
      return { ...this.summary(inst), ...(code && { OTP: code }) };
    }
    return this.session(inst);
  }

  private async load(id: string): Promise<InstitutionDocument> {
    const inst = await this.institutions.findById(id);
    if (!inst) throw new UnauthorizedException('Institution not found');
    return inst;
  }

  /** Uses the pin the facility gave, else geocodes a new address. */
  private async place(
    inst: InstitutionDocument,
    dto: { lat?: number; lng?: number },
    addressChanged: boolean,
  ) {
    if (dto.lat !== undefined && dto.lng !== undefined) {
      inst.lat = dto.lat;
      inst.lng = dto.lng;
    } else if (addressChanged || !hasCoordinates(inst)) {
      const found = await this.geocoding.geocode(inst.address);
      if (found) {
        inst.lat = found.lat;
        inst.lng = found.lng;
      }
    }
  }

  /** Jobs copy the facility's pin, so map results must follow when it moves. */
  private async syncShiftLocations(inst: InstitutionDocument) {
    if (!hasCoordinates(inst)) return;
    await this.connection.collection('shifts').updateMany(
      { organizationId: inst._id },
      {
        $set: {
          location: { type: 'Point', coordinates: [inst.lng, inst.lat] },
        },
      },
    );
  }

  async onboard(id: string, dto: OnboardInstitutionDto) {
    const inst = await this.load(id);
    if (!['Pending', 'Rejected', 'UnderReview'].includes(inst.status)) {
      throw new BadRequestException('This facility has already been onboarded.');
    }
    const addressChanged = inst.address !== dto.address;
    inst.facilityType = dto.facilityType;
    inst.name = dto.name;
    inst.licenseNumber = dto.licenseNumber;
    inst.address = dto.address;
    if (dto.about !== undefined) inst.about = dto.about.trim();
    await this.place(inst, dto, addressChanged);
    inst.status = 'UnderReview';
    inst.reviewNotes = '';
    await inst.save();
    await this.syncShiftLocations(inst);
    await this.notifications.notify(
      'admin',
      null,
      'Facility awaiting review',
      `${inst.name} submitted its licence for verification.`,
      'hospitals',
    );
    return {
      message: 'Onboarding complete, pending review',
      InstitutionId: inst._id,
      Status: inst.status,
    };
  }

  async getProfile(id: string) {
    return this.present(await this.load(id));
  }

  private present(inst: InstitutionDocument) {
    return {
      id: inst._id,
      name: inst.name,
      email: inst.email,
      facilityType: inst.facilityType,
      licenseNumber: inst.licenseNumber || '',
      licenseDocumentUrl: inst.licenseDocumentUrl || '',
      address: inst.address === 'Pending' ? '' : inst.address,
      lat: inst.lat || 0,
      lng: inst.lng || 0,
      hasLocation: hasCoordinates(inst),
      phone: inst.phoneNumber || '',
      isVerified: inst.status === 'Active',
      status: inst.status,
      reviewNotes: inst.reviewNotes || '',
      rating: inst.rating || 0,
      totalReviews: inst.totalReviews || 0,
      logoUrl: inst.logoUrl || '',
      adminName: inst.adminName || '',
      about: inst.about || '',
      website: inst.website || '',
      hrName: inst.hrName || '',
      hrRole: inst.hrRole || '',
      hrPhone: inst.hrPhone || '',
      hrEmail: inst.hrEmail || '',
      hrWhatsApp: inst.hrWhatsApp || '',
    };
  }

  async updateProfile(id: string, dto: UpdateInstitutionProfileDto) {
    const inst = await this.load(id);
    const { lat, lng, phone, ...fields } = dto;
    const addressChanged =
      !!dto.address?.trim() && dto.address.trim() !== inst.address;
    // A verified licence was approved as submitted; changing it needs a fresh review.
    const licenseChanged =
      !!dto.licenseNumber?.trim() &&
      dto.licenseNumber.trim() !== inst.licenseNumber;

    for (const [key, value] of Object.entries({ ...fields, phoneNumber: phone })) {
      if (typeof value !== 'string') continue;
      const required = ['name', 'facilityType', 'address', 'licenseNumber'];
      if (required.includes(key) && !value.trim()) continue;
      inst.set(key, value.trim());
    }
    await this.place(inst, { lat, lng }, addressChanged);
    if (licenseChanged && inst.status === 'Active') {
      inst.status = 'UnderReview';
      inst.isVerified = false;
      await this.notifications.notify(
        'admin',
        null,
        'Licence changed',
        `${inst.name} updated its licence number and needs a new review.`,
        'hospitals',
      );
    }
    await inst.save();
    await this.syncShiftLocations(inst);
    return this.present(inst);
  }

  async setFile(
    id: string,
    field: 'logoUrl' | 'licenseDocumentUrl',
    url: string,
  ) {
    const inst = await this.load(id);
    const previous = inst[field];
    inst[field] = url;
    await inst.save();
    if (previous) await this.cloudinary.destroyByUrl(previous);
  }

  async changePassword(id: string, dto: ChangePasswordDto) {
    const inst = await this.load(id);
    if (!(await bcrypt.compare(dto.currentPassword, inst.passwordHash))) {
      throw new BadRequestException('Your current password is incorrect.');
    }
    inst.passwordHash = await bcrypt.hash(dto.newPassword, 10);
    inst.passwordChangedAt = new Date();
    await inst.save();
    // Every other device is signed out. This one carries on with the new token.
    return {
      message: 'Password changed successfully',
      Token: this.session(inst).Token,
    };
  }
}
