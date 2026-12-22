import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { IsObjectIdPipe } from '@nestjs/mongoose';
import { Auth, CurrentActor } from '../auth/guards/auth.decorator';
import type { Actor } from '../auth/guards/auth.decorator';
import { CreateReportDto, UpdateReportDto } from './dto/report.dto';
import { ReportService } from './report.service';

@Controller('report')
export class ReportController {
  constructor(private readonly service: ReportService) {}

  @Auth('user', 'institution')
  @Post()
  create(@CurrentActor() actor: Actor, @Body() dto: CreateReportDto) {
    return this.service.createReport(actor, dto);
  }

  @Auth('admin')
  @Get()
  getAll() {
    return this.service.getAll();
  }

  @Auth()
  @Get('user/:id')
  byUser(@CurrentActor() actor: Actor, @Param('id', IsObjectIdPipe) id: string) {
    return this.service.getReportsByUser(actor, id);
  }

  @Auth('admin')
  @Put(':id/status')
  update(@Param('id', IsObjectIdPipe) id: string, @Body() dto: UpdateReportDto) {
    return this.service.update(id, dto);
  }
}
