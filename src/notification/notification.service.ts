import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { Actor, Role } from '../auth/guards/auth.decorator';
import {
  Institution,
  InstitutionDocument,
} from '../auth/institution/schemas/institution.schema';
import { User, UserDocument } from '../auth/user/schemas/user.schema';
import { paginate, PaginationQueryDto } from '../common/dto/pagination.dto';
import { BroadcastDto } from './dto/notification.dto';
import { PushService } from './push.service';
import type { PushMessage } from './push.service';
import {
  Broadcast,
  BroadcastDocument,
  Notification,
  NotificationDocument,
} from './schemas/notification.schema';

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @InjectModel(Notification.name)
    private readonly notifications: Model<NotificationDocument>,
    @InjectModel(Broadcast.name)
    private readonly broadcasts: Model<BroadcastDocument>,
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    @InjectModel(Institution.name)
    private readonly institutions: Model<InstitutionDocument>,
    private readonly push: PushService,
  ) {}

  /**
   * Adds to the recipient's notification list, and pushes to professionals' phones.
   * Best effort: a failed alert must never undo the action that triggered it.
   */
  async notify(
    recipientRole: Role,
    recipientId: unknown,
    title: string,
    body: string,
    type = 'general',
  ) {
    try {
      if (
        recipientRole === 'institution' &&
        (await this.institutions.exists({
          _id: new Types.ObjectId(String(recipientId)),
          managedByAdmin: true,
        }))
      ) {
        recipientRole = 'admin';
        recipientId = null;
      }
      await this.notifications.create({
        recipientRole,
        recipientId: recipientId
          ? new Types.ObjectId(String(recipientId))
          : undefined,
        title,
        body,
        type,
      });
    } catch (e) {
      this.logger.error(`Could not store notification: ${(e as Error).message}`);
    }
    if (recipientRole === 'user' && recipientId) {
      void this.push.send([new Types.ObjectId(String(recipientId))], {
        title,
        body,
        data: { type },
      });
    }
  }

  /** Push only. New jobs already show in the app, so they are not copied to every list. */
  async pushToProfessionals(message: PushMessage) {
    try {
      const ids = await this.users.distinct('_id', { status: 'Active' });
      await this.push.send(ids, message);
    } catch (e) {
      this.logger.error(`Could not announce jobs: ${(e as Error).message}`);
    }
  }

  private scope(actor: Actor): any {
    return actor.role === 'admin'
      ? { recipientRole: 'admin' }
      : {
          recipientRole: actor.role,
          recipientId: new Types.ObjectId(actor.userId),
        };
  }

  async list(actor: Actor, query: PaginationQueryDto) {
    const scope = this.scope(actor);
    const [page, unread] = await Promise.all([
      paginate(
        query,
        (skip, limit) =>
          this.notifications
            .find(scope)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .exec(),
        () => this.notifications.countDocuments(scope).exec(),
      ),
      this.notifications.countDocuments({ ...scope, isRead: false }),
    ]);
    return { ...page, unread };
  }

  async markRead(actor: Actor, id: string) {
    const result = await this.notifications.updateOne(
      { ...this.scope(actor), _id: id },
      { isRead: true },
    );
    if (!result.matchedCount) {
      throw new NotFoundException('Notification not found');
    }
    return { success: true };
  }

  async markAllRead(actor: Actor) {
    await this.notifications.updateMany(
      { ...this.scope(actor), isRead: false },
      { isRead: true },
    );
    return { success: true };
  }

  async broadcast(dto: BroadcastDto) {
    const { title, body, audience } = dto;
    const active = { status: { $nin: ['Suspended', 'Deactivated'] } };
    const [userIds, institutionIds] = await Promise.all([
      audience === 'institutions'
        ? []
        : this.users.distinct('_id', { ...active, ...this.chosen(dto) }),
      ['all', 'institutions'].includes(audience)
        ? this.institutions.distinct('_id', {
            ...active,
            managedByAdmin: { $ne: true },
          })
        : [],
    ]);
    const recipients = userIds.length + institutionIds.length;
    if (!recipients) {
      throw new BadRequestException('Nobody matches, so nothing was sent.');
    }
    const row = (recipientRole: Role) => (recipientId: any) => ({
      title,
      body,
      type: 'broadcast',
      recipientRole,
      recipientId,
    });
    await this.notifications.insertMany([
      ...userIds.map(row('user')),
      ...institutionIds.map(row('institution')),
    ]);
    const devices = this.push.isConfigured
      ? await this.push.countDevices(userIds)
      : 0;
    // Thousands of phones take a while, so the admin does not wait for them.
    void this.push.send(userIds, { title, body, data: { type: 'broadcast' } });
    return this.broadcasts.create({
      title,
      body,
      audience,
      filter: this.describe(dto),
      recipients,
      devices,
    });
  }

  private chosen(dto: BroadcastDto): any {
    if (dto.audience === 'selected') {
      return { _id: { $in: dto.userIds!.map((id) => new Types.ObjectId(id)) } };
    }
    if (dto.audience !== 'users') return {};
    const exactly = (text: string) => ({
      $regex: `^\\s*${text.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`,
      $options: 'i',
    });
    return {
      ...(dto.profession && { profession: exactly(dto.profession) }),
      ...(dto.city && { city: exactly(dto.city) }),
      ...(dto.licenseStatus && { licenseStatus: dto.licenseStatus }),
      ...(dto.feePaid !== undefined && {
        hasPaidRegistrationFee: dto.feePaid ? true : { $ne: true },
      }),
    };
  }

  private describe(dto: BroadcastDto): string {
    if (dto.audience !== 'users') return '';
    const licence: Record<string, string> = {
      NotSubmitted: 'licence not submitted',
      Pending: 'licence pending',
      Approved: 'licence approved',
      Rejected: 'licence declined',
    };
    return [
      dto.profession,
      dto.city,
      dto.licenseStatus && licence[dto.licenseStatus],
      dto.feePaid !== undefined && (dto.feePaid ? 'fee paid' : 'fee not paid'),
    ]
      .filter(Boolean)
      .join(', ');
  }

  async listBroadcasts() {
    return this.broadcasts.find().sort({ createdAt: -1 }).limit(50).exec();
  }
}
