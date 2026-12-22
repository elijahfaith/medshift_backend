import { applyDecorators } from '@nestjs/common';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export function IsStrongPassword() {
  return applyDecorators(
    IsNotEmpty(),
    IsString(),
    MaxLength(72),
    Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z\d]).{8,}$/, {
      message:
        'Password must be at least 8 characters with an uppercase letter, a lowercase letter, a number and a special character.',
    }),
  );
}

export class ChangePasswordDto {
  @IsNotEmpty()
  @IsString()
  currentPassword: string;

  @IsStrongPassword()
  newPassword: string;
}
