import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ShiftDocument = Shift & Document;

@Schema({ timestamps: true })
export class Shift {
  @Prop({ type: Types.ObjectId, ref: 'Institution', required: true })
  organizationId: Types.ObjectId;

  @Prop({ required: true })
  department: string;

  @Prop({ required: true })
  position: string;

  @Prop({ default: 'Locum', enum: ['Locum', 'FullTime'] })
  listingType: string;

  /** Locum pay. Zero for full-time roles, which use monthlySalary. */
  @Prop({ default: 0 })
  hourlyRate: number;

  @Prop({ default: 0 })
  monthlySalary: number;

  @Prop({ default: 0 })
  estimatedTotal: number;

  @Prop({ required: true })
  startTime: Date;

  /** Always set for locum shifts; full-time roles are open-ended. */
  @Prop()
  endTime?: Date;

  @Prop({ default: '' })
  description: string;

  @Prop({ default: '' })
  whatsProvided: string;

  @Prop({ default: '' })
  howToGetThere: string;

  @Prop({ default: '' })
  overtimePolicy: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  assignedProfessionalId?: Types.ObjectId;

  @Prop({ default: false })
  isUrgent: boolean;

  @Prop()
  requirements: string;

  @Prop({ default: 0 })
  minYearsExperience: number;

  @Prop({ default: 'Draft' })
  status: string; // Draft, PendingApproval, Open, Filled, Completed, Cancelled

  @Prop({
    type: {
      type: String,
      enum: ['Point'],
      default: 'Point',
    },
    coordinates: {
      type: [Number],
      default: [0, 0], // [longitude, latitude]
    },
  })
  location: {
    type: string;
    coordinates: number[];
  };

  @Prop({ default: false })
  postedByAdmin: boolean;

  /** The strongest alert already pushed for this job, so nobody is alerted twice. */
  @Prop({ default: 'none', enum: ['none', 'new', 'urgent'] })
  announced: string;

  /** Set once the hired professional has been reminded that the shift is about to start. */
  @Prop()
  remindedAt?: Date;

  @Prop()
  accessCode: string;

  @Prop()
  qrCodeData: string;
}

export const ShiftSchema = SchemaFactory.createForClass(Shift);
ShiftSchema.index({ location: '2dsphere' });
ShiftSchema.index({ status: 1, createdAt: -1 });
ShiftSchema.index({ organizationId: 1, createdAt: -1 });
