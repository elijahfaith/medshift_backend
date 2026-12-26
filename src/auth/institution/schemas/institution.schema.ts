import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type InstitutionDocument = Institution & Document;

@Schema({ timestamps: true })
export class Institution {
  @Prop({ required: true, unique: true })
  email: string;

  @Prop({ required: true })
  passwordHash: string;

  /** Sign-ins from before this moment are no longer accepted. */
  @Prop()
  passwordChangedAt?: Date;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  facilityType: string;

  @Prop({ required: true })
  address: string;

  @Prop()
  phoneNumber: string;

  @Prop()
  licenseNumber: string;

  @Prop()
  logoUrl?: string;

  @Prop()
  licenseDocumentUrl?: string;

  @Prop()
  adminName?: string;

  @Prop({ default: '' })
  about: string;

  @Prop({ default: '' })
  website: string;

  @Prop({ default: '' })
  hrName: string;

  @Prop({ default: '' })
  hrRole: string;

  @Prop({ default: '' })
  hrPhone: string;

  @Prop({ default: '' })
  hrEmail: string;

  @Prop({ default: '' })
  hrWhatsApp: string;

  @Prop({ default: '' })
  reviewNotes: string;

  @Prop({ default: 0 })
  lat: number;

  @Prop({ default: 0 })
  lng: number;

  @Prop({ default: false })
  isVerified: boolean;

  /**
   * A facility that has not registered, typed in by an admin to post a job for it. Nobody can
   * sign in to it: admins handle its applicants and hours, and receive its notifications.
   */
  @Prop({ default: false })
  managedByAdmin: boolean;

  @Prop({ default: 0 })
  rating: number;

  @Prop({ default: 0 })
  totalReviews: number;

  /** PendingVerification -> Pending (needs onboarding) -> UnderReview -> Active | Rejected | Suspended */
  @Prop({ default: 'PendingVerification' })
  status: string;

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

export const InstitutionSchema = SchemaFactory.createForClass(Institution);

/** Never let credentials leave the API, whichever query loaded the document. */
InstitutionSchema.set('toJSON', {
  transform: (_doc: unknown, ret: any) => {
    delete ret.passwordHash;
    if (ret.managedByAdmin) delete ret.email; // Only a placeholder.
    delete ret.otp;
    delete ret.otpExpiry;
    delete ret.otpAttempts;
    delete ret.resetToken;
    delete ret.resetTokenExpiry;
    return ret;
  },
});
