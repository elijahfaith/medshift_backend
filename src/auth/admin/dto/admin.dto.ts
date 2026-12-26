import { applyDecorators } from '@nestjs/common';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  ChangePasswordDto,
  IsStrongPassword,
} from '../../../common/dto/password.dto';
import { EmailDto, ResetPasswordDto, VerifyOtpDto } from '../../user/dto/user.dto';

/** Must match PORTAL_SECRET on the server. */
const IsPortalSecret = () =>
  applyDecorators(
    IsNotEmpty({ message: 'Enter the portal secret.' }),
    IsString(),
    MaxLength(200),
  );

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
  @IsPortalSecret()
  portalSecret: string;
}

export class AdminForgotPasswordDto extends EmailDto {
  @IsPortalSecret()
  portalSecret: string;
}

export class AdminVerifyResetDto extends VerifyOtpDto {
  @IsPortalSecret()
  portalSecret: string;
}

export class AdminResetPasswordDto extends ResetPasswordDto {
  @IsPortalSecret()
  portalSecret: string;
}

/** The code emailed by change-password/code confirms the change. */
export class AdminChangePasswordDto extends ChangePasswordDto {
  @IsNotEmpty({ message: 'Enter the code we emailed you.' })
  @IsString()
  otp: string;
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
