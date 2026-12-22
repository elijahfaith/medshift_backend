import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserDocument } from '../auth/user/schemas/user.schema';
import { paginate, PaginationQueryDto } from '../common/dto/pagination.dto';
import { NotificationService } from '../notification/notification.service';
import {
  CreateLicensingCouncilDto,
  CreateVerificationRequestDto,
  UpdateVerificationStatusDto,
  VerificationQueryDto,
} from './dto/verification.dto';
import {
  LicensingCouncil,
  LicensingCouncilDocument,
} from './schemas/licensing-council.schema';
import {
  VerificationRequest,
  VerificationRequestDocument,
  VerificationStatus,
} from './schemas/verification-request.schema';

const NIGERIAN_COUNCILS = [
  ['NMCN', 'Nursing and Midwifery Council of Nigeria'],
  ['MDCN', 'Medical and Dental Council of Nigeria'],
  ['PCN', 'Pharmacy Council of Nigeria'],
  ['MLSCN', 'Medical Laboratory Science Council of Nigeria'],
  ['RRBN', 'Radiographers Registration Board of Nigeria'],
];

const APPLICANT_FIELDS =
  'firstName lastName email phoneNumber profession specialty yearsOfExperience city profilePictureUrl cvUrl licenseStatus hasPaidRegistrationFee createdAt';

@Injectable()
export class VerificationService implements OnModuleInit {
  constructor(
    @InjectModel(LicensingCouncil.name)
    private readonly councils: Model<LicensingCouncilDocument>,
    @InjectModel(VerificationRequest.name)
    private readonly requests: Model<VerificationRequestDocument>,
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    private readonly notifications: NotificationService,
  ) {}

  async onModuleInit() {
    await this.councils.bulkWrite(
      NIGERIAN_COUNCILS.map(([acronym, name]) => ({
        updateOne: {
          filter: { acronym },
          update: { $setOnInsert: { acronym, name } },
          upsert: true,
        },
      })),
    );
  }

  createCouncil(dto: CreateLicensingCouncilDto) {
    return this.councils.create(dto);
  }

  getCouncils(query: PaginationQueryDto) {
    return paginate(
      query,
      (skip, limit) =>
        this.councils.find().sort({ acronym: 1 }).skip(skip).limit(limit).exec(),
      () => this.councils.countDocuments().exec(),
    );
  }

  async submitRequest(userId: string, dto: CreateVerificationRequestDto) {
    const [user, council] = await Promise.all([
      this.users.findById(userId),
      this.councils.findById(dto.licensingCouncilId),
    ]);
    if (!user) throw new NotFoundException('User not found');
    if (!council) throw new BadRequestException('Choose your licensing council.');
    if (user.licenseStatus === 'Approved') {
      throw new BadRequestException('Your licence is already approved.');
    }
    if (user.licenseStatus === 'Pending') {
      throw new BadRequestException('Your licence is already being reviewed.');
    }
    const request = await this.requests.create({
      professionalId: user._id,
      licensingCouncilId: council._id,
      licenseNumber: dto.licenseNumber.trim(),
      dateOfBirth: dto.dateOfBirth,
      documentUrl: dto.documentUrl,
      status: VerificationStatus.Pending,
    });
    user.licenseStatus = 'Pending';
    user.licenseNumber = dto.licenseNumber.trim();
    user.licensingCouncil = council.acronym;
    await user.save();
    await this.notifications.notify(
      'admin',
      null,
      'Licence to review',
      `${user.firstName} ${user.lastName} submitted a ${council.acronym} licence.`,
      'professionals',
    );
    return request;
  }

  getMyLatest(userId: string) {
    return this.requests
      .findOne({ professionalId: new Types.ObjectId(userId) })
      .populate('licensingCouncilId')
      .sort({ createdAt: -1 });
  }

  getRequests(query: VerificationQueryDto) {
    const filter = query.status ? { status: query.status as any } : {};
    return paginate(
      query,
      (skip, limit) =>
        this.requests
          .find(filter)
          .populate('professionalId', APPLICANT_FIELDS)
          .populate('licensingCouncilId')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .exec(),
      () => this.requests.countDocuments(filter).exec(),
    );
  }

  async getRequestById(id: string) {
    const request = await this.requests
      .findById(id)
      .populate('professionalId', APPLICANT_FIELDS)
      .populate('licensingCouncilId');
    if (!request) throw new NotFoundException('Request not found');
    return request;
  }

  async updateRequestStatus(id: string, dto: UpdateVerificationStatusDto) {
    const request = await this.requests.findOneAndUpdate(
      { _id: id, status: VerificationStatus.Pending },
      { status: dto.status, adminNotes: dto.adminNotes ?? '' },
      { returnDocument: 'after' },
    );
    if (!request) {
      throw new BadRequestException('This request has already been decided.');
    }
    const approved = dto.status === 'Approved';
    await this.users.updateOne(
      { _id: request.professionalId },
      { licenseStatus: dto.status, isVerified: approved },
    );
    await this.notifications.notify(
      'user',
      request.professionalId,
      approved ? 'Licence approved' : 'Licence needs attention',
      approved
        ? 'Your practising licence is verified. Facilities can now hire you.'
        : `Your licence could not be approved. ${dto.adminNotes ?? 'Please check the details and submit again.'}`,
      'verification',
    );
    return request;
  }
}
