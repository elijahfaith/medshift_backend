import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

@Schema({ timestamps: true })
export class EscrowPayment {
  @Prop({ type: Types.ObjectId, ref: 'Timesheet', required: true })
  timesheetId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Institution', required: true })
  institutionId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  professionalId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Shift', required: true })
  shiftId: Types.ObjectId;

  /** Bank or Paystack reference recorded when the payout is settled. */
  @Prop({ default: '' })
  paystackReference: string;

  /** What the professional earns, in Naira. */
  @Prop({ required: true })
  amount: number;

  /** MedShift commission billed to the facility on top of the amount. */
  @Prop({ default: 0 })
  platformFee: number;

  @Prop({ default: 'PendingAdminApproval' })
  status: string; // PendingAdminApproval, Processing, Paid, Failed

  @Prop()
  adminNotes: string;

  @Prop()
  processedAt: Date;
}

export type EscrowPaymentDocument = EscrowPayment & Document;
export const EscrowPaymentSchema = SchemaFactory.createForClass(EscrowPayment);
EscrowPaymentSchema.index({ timesheetId: 1 }, { unique: true });
