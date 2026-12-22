import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { IsObjectIdPipe } from '@nestjs/mongoose';
import { Auth, CurrentActor } from '../auth/guards/auth.decorator';
import type { Actor } from '../auth/guards/auth.decorator';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { BroadcastDto } from './dto/notification.dto';
import { NotificationService } from './notification.service';

@Controller('notification')
export class NotificationController {
  constructor(private readonly service: NotificationService) {}

  @Auth()
  @Get()
  list(@CurrentActor() actor: Actor, @Query() query: PaginationQueryDto) {
    return this.service.list(actor, query);
  }

  @Auth('admin')
  @Get('broadcast')
  broadcasts() {
    return this.service.listBroadcasts();
  }

  @Auth('admin')
  @Post('broadcast')
  broadcast(@Body() dto: BroadcastDto) {
    return this.service.broadcast(dto);
  }

  @Auth()
  @Put('read-all')
  readAll(@CurrentActor() actor: Actor) {
    return this.service.markAllRead(actor);
  }

  @Auth()
  @Put(':id/read')
  read(@CurrentActor() actor: Actor, @Param('id', IsObjectIdPipe) id: string) {
    return this.service.markRead(actor, id);
  }
}
