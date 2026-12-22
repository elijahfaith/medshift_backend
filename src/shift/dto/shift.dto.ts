import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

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
