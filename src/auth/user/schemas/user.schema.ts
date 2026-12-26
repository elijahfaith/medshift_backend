import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type UserDocument = User & Document;

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true })
  email: string;

  @Prop({ required: true })
  passwordHash: string;

  /** Sign-ins from before this moment are no longer accepted. */
  @Prop()
  passwordChangedAt?: Date;

  @Prop({ required: true })
  firstName: string;

  @Prop({ required: true })
  lastName: string;

  @Prop()
  phoneNumber: string;

  @Prop()
  profilePictureUrl: string;

  @Prop()
  cvUrl: string;

  @Prop({ default: false })
  hasPaidRegistrationFee: boolean;

  @Prop({ default: '' })
  profession: string;

  @Prop({ default: '' })
  specialty: string;

  @Prop({ default: 0 })
  yearsOfExperience: number;

  @Prop({ default: '' })
  bio: string;

  @Prop({ default: '' })
  city: string;

  @Prop()
  registrationFeePaidAt?: Date;

  /** True once an admin has approved the professional licence. */
  @Prop({ default: false })
  isVerified: boolean;

  @Prop({
    default: 'NotSubmitted',
    enum: ['NotSubmitted', 'Pending', 'Approved', 'Rejected'],
  })
  licenseStatus: string;

  @Prop({ default: '' })
  licenseNumber: string;

  @Prop({ default: '' })
  licensingCouncil: string;

  @Prop({ default: false })
  isListed: boolean;

  @Prop({ default: 0 })
  rating: number;

  @Prop({ default: 0 })
  totalReviews: number;

  @Prop({ default: 0 })
  shiftsCompleted: number;

  @Prop({ default: 'PendingVerification' })
  status: string; // 'PendingVerification', 'Active', 'Suspended', 'Deactivated'

  @Prop()
  otp?: string;

  @Prop()
  otpExpiry?: Date;

  @Prop({ default: 0 })
  otpAttempts?: number;

  /** Hash of the token that allows one password change after a correct reset code. */
  @Prop()
  resetToken?: string;

  @Prop()
  resetTokenExpiry?: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);

/** Never let credentials leave the API, whichever query loaded the document. */
UserSchema.set('toJSON', {
  transform: (_doc: unknown, ret: any) => {
    delete ret.passwordHash;
    delete ret.otp;
    delete ret.otpExpiry;
    delete ret.otpAttempts;
    delete ret.resetToken;
    delete ret.resetTokenExpiry;
    return ret;
  },
});
