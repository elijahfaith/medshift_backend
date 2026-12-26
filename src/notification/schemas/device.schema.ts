import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type DeviceDocument = HydratedDocument<Device>;

/** A phone that receives push notifications. It belongs to whoever signed in on it last. */
@Schema({ timestamps: true })
export class Device {
  @Prop({ required: true, unique: true })
  token: string;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId: Types.ObjectId;
}

export const DeviceSchema = SchemaFactory.createForClass(Device);
