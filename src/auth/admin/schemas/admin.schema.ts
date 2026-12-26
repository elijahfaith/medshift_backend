import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type AdminDocument = Admin & Document;

@Schema({ timestamps: true })
export class Admin {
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

  @Prop({ default: 'Active' })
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

export const AdminSchema = SchemaFactory.createForClass(Admin);

/** Never let credentials leave the API, whichever query loaded the document. */
AdminSchema.set('toJSON', {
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
