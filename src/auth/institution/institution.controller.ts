import {
  Body,
  Controller,
  Get,
  Post,
  Put,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CloudinaryService } from '../../common/cloudinary/cloudinary.service';
import { ChangePasswordDto } from '../../common/dto/password.dto';
import {
  DOCUMENT_FILES,
  IMAGE_FILES,
  singleFile,
  storeUpload,
} from '../../common/uploads';
import { Auth, CurrentActor } from '../guards/auth.decorator';
import type { Actor } from '../guards/auth.decorator';
import {
  EmailDto,
  LoginDto,
  ResetPasswordDto,
  VerifyOtpDto,
} from '../user/dto/user.dto';
import {
  InstitutionRegisterDto,
  OnboardInstitutionDto,
  UpdateInstitutionProfileDto,
} from './dto/institution.dto';
import { InstitutionAuthService } from './institution.service';

@Controller('auth/institution')
export class InstitutionAuthController {
  constructor(
    private readonly service: InstitutionAuthService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('register')
  register(@Body() dto: InstitutionRegisterDto) {
    return this.service.register(dto);
  }

  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.service.login(dto);
  }

  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('verify-otp')
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.service.verifyOtp(dto);
  }

  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @Post('resend-otp')
  resendOtp(@Body() dto: EmailDto) {
    return this.service.sendCode(dto.email, 'verify');
  }

  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @Post('forgot-password')
  forgotPassword(@Body() dto: EmailDto) {
    return this.service.sendCode(dto.email, 'reset');
  }

  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('verify-reset-code')
  verifyResetCode(@Body() dto: VerifyOtpDto) {
    return this.service.verifyResetCode(dto);
  }

  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.service.resetPassword(dto);
  }

  @Auth('institution')
  @Put('onboard')
  onboard(@CurrentActor() actor: Actor, @Body() dto: OnboardInstitutionDto) {
    return this.service.onboard(actor.userId, dto);
  }

  @Auth('institution')
  @Get('profile')
  getProfile(@CurrentActor() actor: Actor) {
    return this.service.getProfile(actor.userId);
  }

  @Auth('institution')
  @Put('profile')
  updateProfile(
    @CurrentActor() actor: Actor,
    @Body() dto: UpdateInstitutionProfileDto,
  ) {
    return this.service.updateProfile(actor.userId, dto);
  }

  @Auth('institution')
  @Put('change-password')
  changePassword(@CurrentActor() actor: Actor, @Body() dto: ChangePasswordDto) {
    return this.service.changePassword(actor.userId, dto);
  }

  @Auth('institution')
  @Post('upload-logo')
  @UseInterceptors(
    singleFile(IMAGE_FILES, 5, 'Only JPG, PNG or WebP images are allowed.'),
  )
  async uploadLogo(
    @CurrentActor() actor: Actor,
    @Req() req: any,
    @UploadedFile() file: any,
  ) {
    const url = await storeUpload(
      this.cloudinary,
      req,
      file,
      'medshift/hospital_logos',
      'image',
    );
    await this.service.setFile(actor.userId, 'logoUrl', url);
    return { url };
  }

  @Auth('institution')
  @Post('upload-license')
  @UseInterceptors(
    singleFile(DOCUMENT_FILES, 10, 'Only PDF, JPG or PNG files are allowed.'),
  )
  async uploadLicense(
    @CurrentActor() actor: Actor,
    @Req() req: any,
    @UploadedFile() file: any,
  ) {
    const url = await storeUpload(
      this.cloudinary,
      req,
      file,
      'medshift/facility_licenses',
      'auto',
    );
    await this.service.setFile(actor.userId, 'licenseDocumentUrl', url);
    return { url };
  }
}
