import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class WithdrawDto {
  @IsInt()
  @Min(500, { message: 'The minimum withdrawal is ₦500.' })
  amount: number;

  @IsNotEmpty()
  @IsString()
  @MaxLength(80)
  bankName: string;

  @Matches(/^\d{10}$/, { message: 'Account number must be 10 digits.' })
  accountNumber: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(120)
  accountName: string;
}

export class UpdateWithdrawalDto {
  @IsIn(['Paid', 'Rejected'])
  status: 'Paid' | 'Rejected';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  adminNotes?: string;
}
