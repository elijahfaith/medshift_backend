import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type SystemConfigDocument = SystemConfig & Document;

@Schema({ timestamps: true })
export class SystemConfig {
  @Prop({ default: 'default' })
  configId: string;

  @Prop({ default: 4000 })
  registrationFeeAmount: number; // In Naira (not kobo)

  /** Added on top of the professional's pay and billed to the facility. */
  @Prop({ default: 0 })
  platformCommissionPercent: number;

  /** When true, facilities can only hire professionals whose licence an admin approved. */
  @Prop({ default: true })
  requireLicenseToHire: boolean;
}

export const SystemConfigSchema = SchemaFactory.createForClass(SystemConfig);
