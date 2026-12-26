import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { FACILITY_TYPES } from '../../auth/institution/dto/institution.dto';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class CreateShiftDto {
  @IsIn(['Locum', 'FullTime'])
  listingType: 'Locum' | 'FullTime';

  @IsNotEmpty()
  @IsString()
  @MaxLength(80)
  department: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(120)
  position: string;

  @ValidateIf((o) => o.listingType === 'Locum')
  @IsNumber()
  @Min(1)
  hourlyRate?: number;

  @ValidateIf((o) => o.listingType === 'FullTime')
  @IsNumber()
  @Min(1)
  monthlySalary?: number;

  @IsDateString()
  startTime: string;

  @ValidateIf((o) => o.listingType === 'Locum')
  @IsDateString()
  endTime?: string;

  @IsOptional()
  @IsBoolean()
  isUrgent?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  requirements?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(50)
  minYearsExperience?: number;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  whatsProvided?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  howToGetThere?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  overtimePolicy?: string;
}

/** A facility that is not on MedShift yet. */
export class TypedFacilityDto {
  @Trim()
  @IsNotEmpty({ message: "Enter the hospital's name." })
  @IsString()
  @MaxLength(120)
  name: string;

  @Trim()
  @IsNotEmpty({ message: "Enter the hospital's address." })
  @IsString()
  @MaxLength(300)
  address: string;

  @IsIn(FACILITY_TYPES)
  facilityType: string;

  /** Shown to professionals as the staffing contact. */
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;
}

/** Needs either a registered facility or the details of one that is not. */
export class AdminCreateShiftDto extends CreateShiftDto {
  @ValidateIf((o) => !o.facility)
  @IsMongoId({ message: 'Choose a hospital, or enter one that is not registered.' })
  institutionId?: string;

  @ValidateIf((o) => !o.institutionId)
  @ValidateNested()
  @Type(() => TypedFacilityDto)
  facility?: TypedFacilityDto;
}

export class UpdateShiftDto {
  @IsOptional()
  @IsIn(['Open', 'Completed', 'Cancelled'])
  status?: 'Open' | 'Completed' | 'Cancelled';

  @IsOptional()
  @IsBoolean()
  isUrgent?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  requirements?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  whatsProvided?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  howToGetThere?: string;
}

export class UpdateApplicationDto {
  @IsIn(['Shortlisted', 'Rejected'])
  status: 'Shortlisted' | 'Rejected';
}

export class ShiftQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsIn(['Locum', 'FullTime'])
  type?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  urgent?: boolean;
}

export class NearbyShiftQueryDto extends PaginationQueryDto {
  @Type(() => Number)
  @IsLatitude()
  lat: number;

  @Type(() => Number)
  @IsLongitude()
  lng: number;

  /** Metres. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(100)
  @Max(1_000_000)
  radius?: number;
}
