import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { IsObjectIdPipe } from '@nestjs/mongoose';
import { Auth, CurrentActor } from '../auth/guards/auth.decorator';
import type { Actor } from '../auth/guards/auth.decorator';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import {
  AdminCreateShiftDto,
  CreateShiftDto,
  NearbyShiftQueryDto,
  ShiftQueryDto,
  UpdateApplicationDto,
  UpdateShiftDto,
} from './dto/shift.dto';
import { ShiftService } from './shift.service';

@Controller('shift')
export class ShiftController {
  constructor(private readonly service: ShiftService) {}

  @Auth('institution')
  @Post()
  create(@CurrentActor() actor: Actor, @Body() dto: CreateShiftDto) {
    return this.service.createShift(actor.userId, dto);
  }

  @Auth('admin')
  @Post('admin')
  createForFacility(@Body() dto: AdminCreateShiftDto) {
    return this.service.createForFacility(dto);
  }

  @Get()
  findAll(@Query() query: ShiftQueryDto) {
    return this.service.getShifts(query);
  }

  @Get('nearby')
  findNearby(@Query() query: NearbyShiftQueryDto) {
    return this.service.getNearbyShifts(query);
  }

  @Auth('institution', 'admin')
  @Get('institution/:id')
  findByInstitution(
    @CurrentActor() actor: Actor,
    @Param('id', IsObjectIdPipe) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.service.getShiftsByInstitution(actor, id, query);
  }

  @Auth('institution', 'admin')
  @Get('institution/:id/staff')
  staff(@CurrentActor() actor: Actor, @Param('id', IsObjectIdPipe) id: string) {
    return this.service.getStaff(actor, id);
  }

  /** Every application the professional has made, newest first. */
  @Auth('user', 'admin')
  @Get('upcoming/:professionalId')
  applications(
    @CurrentActor() actor: Actor,
    @Param('professionalId', IsObjectIdPipe) id: string,
  ) {
    return this.service.applicationsForProfessional(actor, id);
  }

  @Get(':id')
  findOne(@Param('id', IsObjectIdPipe) id: string) {
    return this.service.getShiftById(id);
  }

  @Auth('institution', 'admin')
  @Put(':id')
  update(
    @CurrentActor() actor: Actor,
    @Param('id', IsObjectIdPipe) id: string,
    @Body() dto: UpdateShiftDto,
  ) {
    return this.service.updateShift(actor, id, dto);
  }

  @Auth('user')
  @Post(':id/apply')
  apply(@CurrentActor() actor: Actor, @Param('id', IsObjectIdPipe) id: string) {
    return this.service.applyForShift(actor, id);
  }

  @Auth('institution', 'admin')
  @Get(':id/applicants')
  applicants(
    @CurrentActor() actor: Actor,
    @Param('id', IsObjectIdPipe) id: string,
  ) {
    return this.service.getApplicantsForShift(actor, id);
  }

  @Auth('institution', 'admin')
  @Post('application/:id/hire')
  hire(@CurrentActor() actor: Actor, @Param('id', IsObjectIdPipe) id: string) {
    return this.service.hireApplicant(actor, id);
  }

  @Auth('user')
  @Post('application/:id/withdraw')
  withdraw(
    @CurrentActor() actor: Actor,
    @Param('id', IsObjectIdPipe) id: string,
  ) {
    return this.service.withdrawApplication(actor, id);
  }

  @Auth('institution', 'admin')
  @Put('application/:id/status')
  decide(
    @CurrentActor() actor: Actor,
    @Param('id', IsObjectIdPipe) id: string,
    @Body() dto: UpdateApplicationDto,
  ) {
    return this.service.updateApplication(actor, id, dto.status);
  }
}
