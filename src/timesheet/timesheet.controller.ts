import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { IsObjectIdPipe } from '@nestjs/mongoose';
import { Auth, CurrentActor } from '../auth/guards/auth.decorator';
import type { Actor } from '../auth/guards/auth.decorator';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import {
  ClockOutDto,
  CreateTimesheetDto,
  UpdateTimesheetStatusDto,
} from './dto/timesheet.dto';
import { TimesheetService } from './timesheet.service';

@Controller('timesheet')
export class TimesheetController {
  constructor(private readonly service: TimesheetService) {}

  @Auth('user')
  @Post('clock-in')
  clockIn(@CurrentActor() actor: Actor, @Body() dto: CreateTimesheetDto) {
    return this.service.clockIn(actor, dto);
  }

  @Auth('user')
  @Post(':id/clock-out')
  clockOut(
    @CurrentActor() actor: Actor,
    @Param('id', IsObjectIdPipe) id: string,
    @Body() dto: ClockOutDto,
  ) {
    return this.service.clockOut(actor, id, dto);
  }

  @Auth('user', 'admin')
  @Get('professional/:id')
  byProfessional(
    @CurrentActor() actor: Actor,
    @Param('id', IsObjectIdPipe) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.service.getByProfessional(actor, id, query);
  }

  @Auth('institution', 'admin')
  @Get('institution/:id')
  byInstitution(
    @CurrentActor() actor: Actor,
    @Param('id', IsObjectIdPipe) id: string,
  ) {
    return this.service.getByInstitution(actor, id);
  }

  @Auth('institution', 'admin')
  @Put(':id/status')
  updateStatus(
    @CurrentActor() actor: Actor,
    @Param('id', IsObjectIdPipe) id: string,
    @Body() dto: UpdateTimesheetStatusDto,
  ) {
    return this.service.updateStatus(actor, id, dto);
  }
}
