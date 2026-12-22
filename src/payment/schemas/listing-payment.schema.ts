import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ListingPaymentDocument = HydratedDocument<ListingPayment>;

/** One attempt to pay the one-time registration fee, priced when it was started. */
@Schema({ timestamps: true })
export class ListingPayment {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ required: true, unique: true })
  reference: string;

  @Prop({ required: true })
  amountKobo: number;

  @Prop({ default: 'Pending', enum: ['Pending', 'Success', 'Failed'] })
  status: string;

  @Prop()
  channel?: string;

  @Prop()
  paidAt?: Date;
}

export const ListingPaymentSchema =
  SchemaFactory.createForClass(ListingPayment);
