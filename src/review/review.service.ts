import {
  BadRequestException,
  ConflictException,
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
import { User, UserDocument } from '../auth/user/schemas/user.schema';
import { paginate } from '../common/dto/pagination.dto';
import { NotificationService } from '../notification/notification.service';
import { Shift, ShiftDocument } from '../shift/schemas/shift.schema';
import {
  CreateReviewDto,
  ReviewQueryDto,
  UpdateReviewDto,
} from './dto/review.dto';
import { Review, ReviewDocument } from './schemas/review.schema';

@Injectable()
export class ReviewService {
  constructor(
    @InjectModel(Review.name) private readonly reviews: Model<ReviewDocument>,
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    @InjectModel(Institution.name)
    private readonly institutions: Model<InstitutionDocument>,
    @InjectModel(Shift.name) private readonly shifts: Model<ShiftDocument>,
    private readonly notifications: NotificationService,
  ) {}

  async createReview(actor: Actor, dto: CreateReviewDto) {
    const shift = await this.shifts.findById(dto.shiftId);
    const byFacility = actor.role === 'institution';
    const reviewer = byFacility
      ? shift?.organizationId
      : shift?.assignedProfessionalId;
    const reviewee = byFacility
      ? shift?.assignedProfessionalId
      : shift?.organizationId;
    if (!shift || !reviewee || String(reviewer) !== actor.userId) {
      throw new NotFoundException('You did not take part in this shift.');
    }
    if (shift.status !== 'Completed') {
      throw new BadRequestException('You can leave a review once the shift is completed.');
    }
    let review: ReviewDocument;
    try {
      review = await this.reviews.create({
        shiftId: shift._id,
        reviewerId: reviewer,
        revieweeId: reviewee,
        rating: dto.rating,
        comment: dto.comment?.trim(),
        type: byFacility ? 'InstitutionToPro' : 'ProToInstitution',
      });
    } catch (e: any) {
      if (e?.code === 11000) {
        throw new ConflictException('You have already reviewed this shift.');
      }
      throw e;
    }
    await this.updateReputation(review);
    await this.notifications.notify(
      byFacility ? 'user' : 'institution',
      reviewee,
      'New review',
      `You received a ${dto.rating}-star review for ${shift.position}.`,
      'reviews',
    );
    return review;
  }

  async getReviewsByUser(actor: Actor, userId: string, query: ReviewQueryDto) {
    assertSelfOrAdmin(actor, userId);
    const id = new Types.ObjectId(userId);
    const filter =
      query.type === 'given' ? { reviewerId: id } : { revieweeId: id };
    return paginate(
      query,
      async (skip, limit) => {
        const rows = await this.reviews
          .find(filter)
          .populate({
            path: 'shiftId',
            select: 'position department startTime organizationId assignedProfessionalId',
            populate: [
              { path: 'organizationId', select: 'name logoUrl' },
              {
                path: 'assignedProfessionalId',
                select: 'firstName lastName profession profilePictureUrl',
              },
            ],
          })
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit);
        return rows.map((row) => {
          const shift: any = row.shiftId;
          const pro = shift?.assignedProfessionalId;
          return {
            ...row.toJSON(),
            hospitalName: shift?.organizationId?.name ?? 'Facility',
            professionalName: pro
              ? `${pro.firstName} ${pro.lastName}`
              : 'Professional',
          };
        });
      },
      () => this.reviews.countDocuments(filter).exec(),
    );
  }

  async updateReview(actor: Actor, id: string, dto: UpdateReviewDto) {
    const review = await this.reviews.findOneAndUpdate(
      { _id: id, reviewerId: new Types.ObjectId(actor.userId) },
      dto,
      { returnDocument: 'after' },
    );
    if (!review) throw new NotFoundException('Review not found');
    await this.updateReputation(review);
    return review;
  }

  private async updateReputation(review: ReviewDocument) {
    const [stats] = await this.reviews.aggregate([
      { $match: { revieweeId: review.revieweeId } },
      { $group: { _id: null, rating: { $avg: '$rating' }, total: { $sum: 1 } } },
    ]);
    const target: Model<any> =
      review.type === 'InstitutionToPro' ? this.users : this.institutions;
    await target.updateOne(
      { _id: review.revieweeId },
      { rating: Math.round(stats.rating * 10) / 10, totalReviews: stats.total },
    );
  }
}
