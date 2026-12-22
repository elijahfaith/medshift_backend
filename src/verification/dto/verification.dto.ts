import {
  IsDateString,
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

export class CreateLicensingCouncilDto {
  @IsNotEmpty()
  @IsString()
  name: string;

  @IsNotEmpty()
  @IsString()
  acronym: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateVerificationRequestDto {
  @IsMongoId()
  licensingCouncilId: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(60)
  licenseNumber: string;

  @IsDateString()
  dateOfBirth: string;

  /** Returned by POST /verification/upload-document. */
  @IsUrl({ require_tld: false })
  documentUrl: string;
}

export class UpdateVerificationStatusDto {
  @IsIn(['Approved', 'Rejected'])
  status: 'Approved' | 'Rejected';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  adminNotes?: string;
}

export class VerificationQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['Pending', 'Approved', 'Rejected'])
  status?: string;
}
