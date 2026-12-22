import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { IsStrongPassword } from '../../../common/dto/password.dto';

export class CreateAdminDto {
  @IsNotEmpty()
  @IsString()
  firstName: string;

  @IsNotEmpty()
  @IsString()
  lastName: string;

  @IsEmail()
  email: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsStrongPassword()
  password: string;
}

export class AdminRegisterDto extends CreateAdminDto {
  /** Must match ADMIN_SETUP_KEY on the server. Only used to create the first admin. */
  @IsNotEmpty()
  @IsString()
  setupKey: string;
}

export class UpdateInstitutionStatusDto {
  @IsIn(['Active', 'Rejected', 'Suspended'])
  status: 'Active' | 'Rejected' | 'Suspended';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateUserStatusDto {
  @IsIn(['Active', 'Suspended'])
  status: 'Active' | 'Suspended';
}

export class UpdateUserVerificationDto {
  @IsBoolean()
  isVerified: boolean;
}
