import {
  IsIn,
  IsLatitude,
  IsLongitude,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class CreateTimesheetDto {
  @IsMongoId()
  shiftId: string;

  /** Six-digit code or scanned QR value shown by the facility. */
  @IsNotEmpty()
  @IsString()
  accessCode: string;

  @IsOptional()
  @IsLatitude()
  lat?: number;

  @IsOptional()
  @IsLongitude()
  lng?: number;
}

export class ClockOutDto {
  @IsNotEmpty()
  @IsString()
  accessCode: string;
}

export class UpdateTimesheetStatusDto {
  @IsIn(['Approved', 'Rejected'])
  status: 'Approved' | 'Rejected';

  /** Lets the facility correct the hours before approving. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(72)
  approvedHours?: number;
}
