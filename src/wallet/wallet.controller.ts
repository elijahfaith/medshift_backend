import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { IsObjectIdPipe } from '@nestjs/mongoose';
import { Auth, CurrentActor } from '../auth/guards/auth.decorator';
import type { Actor } from '../auth/guards/auth.decorator';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { UpdateWithdrawalDto, WithdrawDto } from './dto/wallet.dto';
import { WalletService } from './wallet.service';

@Controller('wallet')
export class WalletController {
  constructor(private readonly service: WalletService) {}

  @Auth('user')
  @Get()
  getWallet(@CurrentActor() actor: Actor) {
    return this.service.getWallet(actor.userId);
  }

  @Auth('user')
  @Post('withdraw')
  withdraw(@CurrentActor() actor: Actor, @Body() dto: WithdrawDto) {
    return this.service.withdraw(actor.userId, dto);
  }

  @Auth('admin')
  @Get('withdrawals')
  withdrawals(@Query() query: PaginationQueryDto) {
    return this.service.listWithdrawals(query);
  }

  @Auth('admin')
  @Put('withdrawals/:id')
  updateWithdrawal(
    @Param('id', IsObjectIdPipe) id: string,
    @Body() dto: UpdateWithdrawalDto,
  ) {
    return this.service.updateWithdrawal(id, dto);
  }
}
