import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import { IsObjectIdPipe } from '@nestjs/mongoose';
import { Auth, CurrentActor } from '../auth/guards/auth.decorator';
import type { Actor } from '../auth/guards/auth.decorator';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { UpdatePaymentStatusDto, UpdateSettingsDto } from './dto/payment.dto';
import { PaymentService } from './payment.service';

@Controller('payment')
export class PaymentController {
  constructor(private readonly service: PaymentService) {}

  @Auth('admin')
  @Get()
  getAll(@Query() query: PaginationQueryDto) {
    return this.service.getAll(query);
  }

  @Auth('admin')
  @Get('settings')
  settings() {
    return this.service.getSettings();
  }

  @Auth('admin')
  @Put('settings')
  updateSettings(@Body() dto: UpdateSettingsDto) {
    return this.service.updateSettings(dto);
  }

  @Auth('institution', 'admin')
  @Get('institution/:id')
  forInstitution(
    @CurrentActor() actor: Actor,
    @Param('id', IsObjectIdPipe) id: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.service.getForInstitution(actor, id, query);
  }

  @Auth('admin')
  @Get(':id')
  getById(@Param('id', IsObjectIdPipe) id: string) {
    return this.service.getById(id);
  }

  @Auth('admin')
  @Put(':id/status')
  updateStatus(
    @Param('id', IsObjectIdPipe) id: string,
    @Body() dto: UpdatePaymentStatusDto,
  ) {
    return this.service.updateStatus(id, dto);
  }
}
