import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { IsObjectIdPipe } from '@nestjs/mongoose';
import { Throttle } from '@nestjs/throttler';
import { ChangePasswordDto } from '../../common/dto/password.dto';
import { Auth, CurrentActor } from '../guards/auth.decorator';
import type { Actor } from '../guards/auth.decorator';
import { LoginDto, VerifyOtpDto } from '../user/dto/user.dto';
import { AdminAuthService } from './admin.service';
import {
  AdminChangePasswordDto,
  AdminForgotPasswordDto,
  AdminRegisterDto,
  AdminResetPasswordDto,
  AdminVerifyResetDto,
  CreateAdminDto,
  UpdateInstitutionStatusDto,
  UpdateUserStatusDto,
  UpdateUserVerificationDto,
} from './dto/admin.dto';

@Controller('auth/admin')
export class AdminAuthController {
  constructor(private readonly service: AdminAuthService) {}

  // Sign-up and password reset are open to anyone who knows PORTAL_SECRET.
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @Post('register')
  register(@Body() dto: AdminRegisterDto) {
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
  @Post('forgot-password')
  forgotPassword(@Body() dto: AdminForgotPasswordDto) {
    return this.service.forgotPassword(dto);
  }

  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('verify-reset-code')
  verifyResetCode(@Body() dto: AdminVerifyResetDto) {
    return this.service.verifyResetCode(dto);
  }

  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Post('reset-password')
  resetPassword(@Body() dto: AdminResetPasswordDto) {
    return this.service.resetPassword(dto);
  }

  /** Checks both passwords and emails the code that the change itself needs. */
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @Auth('admin')
  @Post('change-password/code')
  changePasswordCode(
    @CurrentActor() actor: Actor,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.service.sendChangePasswordCode(actor.userId, dto);
  }

  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @Auth('admin')
  @Put('change-password')
  changePassword(
    @CurrentActor() actor: Actor,
    @Body() dto: AdminChangePasswordDto,
  ) {
    return this.service.changePassword(actor.userId, dto);
  }

  @Auth('admin')
  @Get('admins')
  admins() {
    return this.service.listAdmins();
  }

  @Auth('admin')
  @Post('admins')
  createAdmin(@Body() dto: CreateAdminDto) {
    return this.service.createAdmin(dto);
  }

  @Auth('admin')
  @Get('dashboard/stats')
  stats() {
    return this.service.getDashboardOverview();
  }

  @Auth('admin')
  @Get('institutions')
  institutions() {
    return this.service.getAllInstitutions();
  }

  @Auth('admin')
  @Get('institution/:id')
  institution(@Param('id', IsObjectIdPipe) id: string) {
    return this.service.getInstitutionDetail(id);
  }

  @Auth('admin')
  @Put('institution/:id/status')
  institutionStatus(
    @Param('id', IsObjectIdPipe) id: string,
    @Body() dto: UpdateInstitutionStatusDto,
  ) {
    return this.service.updateInstitutionStatus(id, dto);
  }

  @Auth('admin')
  @Get('users')
  users() {
    return this.service.getAllUsers();
  }

  @Auth('admin')
  @Get('user/:id')
  user(@Param('id', IsObjectIdPipe) id: string) {
    return this.service.getUserDetail(id);
  }

  @Auth('admin')
  @Put('user/:id/verify')
  verifyUser(
    @Param('id', IsObjectIdPipe) id: string,
    @Body() dto: UpdateUserVerificationDto,
  ) {
    return this.service.updateUserVerification(id, dto.isVerified);
  }

  @Auth('admin')
  @Put('user/:id/status')
  userStatus(
    @Param('id', IsObjectIdPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    return this.service.updateUserStatus(id, dto.status);
  }

  @Auth('admin')
  @Get('shifts')
  shifts() {
    return this.service.getAllShifts();
  }

  @Auth('admin')
  @Put('shift/:id/approve')
  approveShift(@Param('id', IsObjectIdPipe) id: string) {
    return this.service.approveShift(id);
  }
}
