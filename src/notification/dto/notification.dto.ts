import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export const AUDIENCES = ['all', 'users', 'institutions', 'selected'] as const;

export class BroadcastDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  title: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(500)
  body: string;

  /** "selected" sends to the professionals in userIds. */
  @IsIn(AUDIENCES)
  audience: (typeof AUDIENCES)[number];

  @ValidateIf((o) => o.audience === 'selected')
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1000)
  @IsMongoId({ each: true })
  userIds?: string[];

  // The rest narrow down "users".

  @IsOptional()
  @IsString()
  @MaxLength(80)
  profession?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsIn(['NotSubmitted', 'Pending', 'Approved', 'Rejected'])
  licenseStatus?: string;

  @IsOptional()
  @IsBoolean()
  feePaid?: boolean;
}

export class DeviceDto {
  @IsNotEmpty()
  @IsString()
  @MaxLength(4096)
  token: string;
}
