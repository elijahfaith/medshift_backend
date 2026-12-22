import { Injectable, Logger, NotFoundException } from '@nestjs/common';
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
  ) {}

  /** Best effort: a failed alert must never undo the action that triggered it. */
  async notify(
    recipientRole: Role,
    recipientId: unknown,
    title: string,
    body: string,
    type = 'general',
  ) {
    try {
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
    const active = { status: { $nin: ['Suspended', 'Deactivated'] } };
    const [userIds, institutionIds] = await Promise.all([
      dto.audience === 'institutions' ? [] : this.users.distinct('_id', active),
      dto.audience === 'users' ? [] : this.institutions.distinct('_id', active),
    ]);
    const base = { title: dto.title, body: dto.body, type: 'broadcast' };
    await this.notifications.insertMany([
      ...userIds.map((recipientId: any) => ({
        ...base,
        recipientRole: 'user',
        recipientId,
      })),
      ...institutionIds.map((recipientId: any) => ({
        ...base,
        recipientRole: 'institution',
        recipientId,
      })),
    ]);
    return this.broadcasts.create({
      ...dto,
      recipients: userIds.length + institutionIds.length,
    });
  }

  async listBroadcasts() {
    return this.broadcasts.find().sort({ createdAt: -1 }).limit(50).exec();
  }
}
