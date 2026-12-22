import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { IsObjectIdPipe } from '@nestjs/mongoose';
import { Auth, CurrentActor } from '../auth/guards/auth.decorator';
import type { Actor } from '../auth/guards/auth.decorator';
import { CloudinaryService } from '../common/cloudinary/cloudinary.service';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { DOCUMENT_FILES, singleFile, storeUpload } from '../common/uploads';
import {
  CreateLicensingCouncilDto,
  CreateVerificationRequestDto,
  UpdateVerificationStatusDto,
  VerificationQueryDto,
} from './dto/verification.dto';
import { VerificationService } from './verification.service';

@Controller('verification')
export class VerificationController {
  constructor(
    private readonly service: VerificationService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  @Get('council')
  getCouncils(@Query() query: PaginationQueryDto) {
    return this.service.getCouncils(query);
  }

  @Auth('admin')
  @Post('council')
  createCouncil(@Body() dto: CreateLicensingCouncilDto) {
    return this.service.createCouncil(dto);
  }

  @Auth('user')
  @Post('upload-document')
  @UseInterceptors(
    singleFile(DOCUMENT_FILES, 5, 'Only PDF, JPG or PNG files are allowed.'),
  )
  async uploadDocument(@Req() req: any, @UploadedFile() file: any) {
    return {
      url: await storeUpload(
        this.cloudinary,
        req,
        file,
        'medshift/professional_licenses',
        'auto',
      ),
    };
  }

  @Auth('user')
  @Post('request')
  submitRequest(
    @CurrentActor() actor: Actor,
    @Body() dto: CreateVerificationRequestDto,
  ) {
    return this.service.submitRequest(actor.userId, dto);
  }

  @Auth('user')
  @Get('request/me')
  async myRequest(@CurrentActor() actor: Actor) {
    return { request: await this.service.getMyLatest(actor.userId) };
  }

  @Auth('admin')
  @Get('request')
  getAllRequests(@Query() query: VerificationQueryDto) {
    return this.service.getRequests(query);
  }

  @Auth('admin')
  @Get('request/:id')
  getRequestById(@Param('id', IsObjectIdPipe) id: string) {
    return this.service.getRequestById(id);
  }

  @Auth('admin')
  @Put('request/:id/status')
  updateRequestStatus(
    @Param('id', IsObjectIdPipe) id: string,
    @Body() dto: UpdateVerificationStatusDto,
  ) {
    return this.service.updateRequestStatus(id, dto);
  }
}
