import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdatePaymentStatusDto {
  @IsIn(['Processing', 'Paid', 'Failed'])
  status: 'Processing' | 'Paid' | 'Failed';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  adminNotes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string;
}

export class UpdateFeeDto {
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(1_000_000)
  amountNaira: number;
}

export class UpdateSettingsDto {
  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(1_000_000)
  registrationFeeAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  platformCommissionPercent?: number;

  @IsOptional()
  @IsBoolean()
  requireLicenseToHire?: boolean;
}
