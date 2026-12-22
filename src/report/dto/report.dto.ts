import {
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateReportDto {
  /** The job being reported. Facilities raising a support ticket leave it out. */
  @IsOptional()
  @IsMongoId()
  shiftId?: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(200)
  reason: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;
}

export class UpdateReportDto {
  @IsIn(['Open', 'In Review', 'Resolved', 'Closed'])
  status: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  adminNotes?: string;
}
