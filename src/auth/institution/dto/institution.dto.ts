import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { IsStrongPassword } from '../../../common/dto/password.dto';

const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export const FACILITY_TYPES = [
  'Hospital',
  'Clinic',
  'Pharmacy',
  'Diagnostic Centre',
  'Laboratory',
  'Maternity Home',
  'Other',
];

export class InstitutionRegisterDto {
  @Trim()
  @IsNotEmpty()
  @IsString()
  firstName: string;

  @Trim()
  @IsNotEmpty()
  @IsString()
  lastName: string;

  @Trim()
  @IsEmail()
  email: string;

  @Trim()
  @IsNotEmpty()
  @IsString()
  phone: string;

  @Trim()
  @IsNotEmpty()
  @IsString()
  @MaxLength(120)
  name: string;

  @IsIn(FACILITY_TYPES)
  facilityType: string;

  @IsStrongPassword()
  password: string;

  @IsOptional()
  @IsString()
  clientType?: string;
}

class FacilityLocationDto {
  /** Optional pin. Without one the address is geocoded on the server. */
  @IsOptional()
  @Type(() => Number)
  @IsLatitude()
  lat?: number;

  @IsOptional()
  @Type(() => Number)
  @IsLongitude()
  lng?: number;
}

export class OnboardInstitutionDto extends FacilityLocationDto {
  @IsIn(FACILITY_TYPES)
  facilityType: string;

  @Trim()
  @IsNotEmpty()
  @IsString()
  @MaxLength(120)
  name: string;

  @Trim()
  @IsNotEmpty()
  @IsString()
  licenseNumber: string;

  @Trim()
  @IsNotEmpty()
  @IsString()
  address: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  about?: string;
}

export class UpdateInstitutionProfileDto extends FacilityLocationDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsIn(FACILITY_TYPES)
  facilityType?: string;

  @IsOptional()
  @IsString()
  licenseNumber?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  adminName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  about?: string;

  @IsOptional()
  @IsString()
  website?: string;

  @IsOptional()
  @IsString()
  hrName?: string;

  @IsOptional()
  @IsString()
  hrRole?: string;

  @IsOptional()
  @IsString()
  hrPhone?: string;

  @IsOptional()
  @IsString()
  hrEmail?: string;

  @IsOptional()
  @IsString()
  hrWhatsApp?: string;
}
