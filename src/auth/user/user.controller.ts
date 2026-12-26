import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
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
  CV_FILES,
  IMAGE_FILES,
  singleFile,
  storeUpload,
} from '../../common/uploads';
import { Auth, CurrentActor } from '../guards/auth.decorator';
import type { Actor } from '../guards/auth.decorator';
import {
  DeleteAccountDto,
  EmailDto,
  LoginDto,
  ResetPasswordDto,
  UpdateProfileDto,
  UserRegisterDto,
  VerifyOtpDto,
} from './dto/user.dto';
import { UserAuthService } from './user.service';

@Controller('auth/user')
export class UserAuthController {
  constructor(
    private readonly service: UserAuthService,
    private readonly cloudinary: CloudinaryService,
  ) {}

  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('register')
  register(@Body() dto: UserRegisterDto) {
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

  @Auth('user')
  @Get('profile')
  getProfile(@CurrentActor() actor: Actor) {
    return this.service.getProfile(actor.userId);
  }

  @Auth('user')
  @Put('profile')
  updateProfile(@CurrentActor() actor: Actor, @Body() dto: UpdateProfileDto) {
    return this.service.updateProfile(actor.userId, dto);
  }

  @Auth('user')
  @Put('change-password')
  changePassword(@CurrentActor() actor: Actor, @Body() dto: ChangePasswordDto) {
    return this.service.changePassword(actor.userId, dto);
  }

  @Auth('user')
  @Get('export')
  exportData(@CurrentActor() actor: Actor) {
    return this.service.exportData(actor.userId);
  }

  @Auth('user')
  @HttpCode(200)
  @Delete('account')
  deleteAccount(@CurrentActor() actor: Actor, @Body() dto: DeleteAccountDto) {
    return this.service.deleteAccount(actor.userId, dto.password);
  }

  @Auth('user')
  @Post('upload-cv')
  @UseInterceptors(
    singleFile(CV_FILES, 10, 'Only PDF and Word documents are allowed for a CV.'),
  )
  async uploadCv(
    @CurrentActor() actor: Actor,
    @Req() req: any,
    @UploadedFile() file: any,
  ) {
    const url = await storeUpload(
      this.cloudinary,
      req,
      file,
      'medshift/cv_documents',
      'auto',
    );
    await this.service.setFile(actor.userId, 'cvUrl', url);
    return { url };
  }

  @Auth('user')
  @Post('upload-profile-picture')
  @UseInterceptors(
    singleFile(IMAGE_FILES, 5, 'Only JPG, PNG, WebP or HEIC images are allowed.'),
  )
  async uploadProfilePicture(
    @CurrentActor() actor: Actor,
    @Req() req: any,
    @UploadedFile() file: any,
  ) {
    const url = await storeUpload(
      this.cloudinary,
      req,
      file,
      'medshift/profile_pictures',
      'image',
    );
    await this.service.setFile(actor.userId, 'profilePictureUrl', url);
    return { url };
  }
}
