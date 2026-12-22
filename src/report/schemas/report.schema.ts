import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ReportDocument = Report & Document;

@Schema({ timestamps: true })
export class Report {
  @Prop({ type: Types.ObjectId, required: true })
  reporterId: Types.ObjectId;

  @Prop({ default: 'user', enum: ['user', 'institution'] })
  reporterRole: string;

  @Prop({ default: '' })
  reporterName: string;

  @Prop({ type: Types.ObjectId, ref: 'Shift' })
  shiftId?: Types.ObjectId;

  @Prop({ required: true })
  hospitalName: string;

  @Prop({ required: true })
  reason: string;

  @Prop()
  comment: string;

  @Prop({ default: '' })
  adminNotes: string;

  @Prop({ default: 'Open', enum: ['Open', 'In Review', 'Resolved', 'Closed'] })
  status: string;

  @Prop({ required: true, unique: true })
  ticketNumber: string;
}

export const ReportSchema = SchemaFactory.createForClass(Report);
