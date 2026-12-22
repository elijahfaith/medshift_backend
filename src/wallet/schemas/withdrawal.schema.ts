import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type WithdrawalDocument = HydratedDocument<Withdrawal>;

@Schema({ timestamps: true })
export class Withdrawal {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Transaction' })
  transactionId?: Types.ObjectId;

  @Prop({ required: true })
  amount: number;

  @Prop({ required: true })
  bankName: string;

  @Prop({ required: true })
  accountNumber: string;

  @Prop({ required: true })
  accountName: string;

  @Prop({ default: 'Processing', enum: ['Processing', 'Paid', 'Rejected'] })
  status: string;

  @Prop({ default: '' })
  adminNotes: string;

  @Prop()
  processedAt?: Date;
}

export const WithdrawalSchema = SchemaFactory.createForClass(Withdrawal);
