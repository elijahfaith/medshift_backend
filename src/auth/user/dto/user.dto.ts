import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsStrongPassword } from '../../../common/dto/password.dto';

const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class UserRegisterDto {
  @Trim()
  @IsNotEmpty()
  @IsString()
  firstName: string;

  @Trim()
  @IsNotEmpty({ message: 'Please enter your first and last name.' })
  @IsString()
  lastName: string;

  @Trim()
  @IsEmail()
  email: string;

  @Trim()
  @IsNotEmpty()
  @IsString()
  phone: string;

  @IsOptional()
  @IsString()
  profession?: string;

  @IsOptional()
  @IsString()
  specialty?: string;

  @IsStrongPassword()
  password: string;

  /** Firebase token of the phone signing up, so it can receive push notifications. */
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  fcmToken?: string;

  @IsOptional()
  @IsString()
  clientType?: string;
}

export class LoginDto {
  @Trim()
  @IsEmail()
  email: string;

  @IsNotEmpty()
  @IsString()
  password: string;

  @IsOptional()
  @IsString()
  clientType?: string;
}

export class EmailDto {
  @Trim()
  @IsEmail()
  email: string;
}

export class VerifyOtpDto extends EmailDto {
  @IsNotEmpty()
  @IsString()
  otp: string;
}

/** The token comes from verify-reset-code. */
export class ResetPasswordDto extends EmailDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(200)
  resetToken: string;

  @IsStrongPassword()
  newPassword: string;
}

export class DeleteAccountDto {
  @IsNotEmpty()
  @IsString()
  password: string;
}

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  lastName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  profession?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  specialty?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(60)
  yearsOfExperience?: number;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  bio?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;
}
