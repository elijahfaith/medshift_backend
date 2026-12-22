import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type NotificationDocument = HydratedDocument<Notification>;

@Schema({ timestamps: true })
export class Notification {
  @Prop({ required: true, enum: ['user', 'institution', 'admin'] })
  recipientRole: string;

  /** Empty for admin alerts, which every admin shares. */
  @Prop({ type: Types.ObjectId })
  recipientId?: Types.ObjectId;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  body: string;

  /** Screen hint for clients: jobs, applications, wallet, verification, reviews, broadcast... */
  @Prop({ default: 'general' })
  type: string;

  @Prop({ default: false })
  isRead: boolean;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);
NotificationSchema.index({ recipientRole: 1, recipientId: 1, createdAt: -1 });

export type BroadcastDocument = HydratedDocument<Broadcast>;

@Schema({ timestamps: true })
export class Broadcast {
  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  body: string;

  @Prop({ required: true, enum: ['all', 'users', 'institutions'] })
  audience: string;

  @Prop({ default: 0 })
  recipients: number;
}

export const BroadcastSchema = SchemaFactory.createForClass(Broadcast);
