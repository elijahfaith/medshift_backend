import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Auth, CurrentActor } from '../auth/guards/auth.decorator';
import type { Actor } from '../auth/guards/auth.decorator';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { UpdateFeeDto } from './dto/payment.dto';
import { PaymentService } from './payment.service';
import { PaystackService } from './paystack.service';

/** Registered before PaymentController so these paths are not read as `payment/:id`. */
@Controller('payment')
export class PaystackController {
  constructor(
    private readonly service: PaystackService,
    private readonly payments: PaymentService,
  ) {}

  @Get('registration-fee')
  getRegistrationFee() {
    return this.service.getRegistrationFee();
  }

  @Auth('admin')
  @Post('registration-fee')
  async updateRegistrationFee(@Body() dto: UpdateFeeDto) {
    await this.payments.updateSettings({
      registrationFeeAmount: dto.amountNaira,
    });
    return { success: true, newAmountNaira: dto.amountNaira };
  }

  @Auth('admin')
  @Get('listing')
  listFees(@Query() query: PaginationQueryDto) {
    return this.service.listFees(query);
  }

  @Auth('user')
  @Post('listing/initialize')
  initialize(@CurrentActor() actor: Actor) {
    return this.service.initialize(actor.userId);
  }

  @Auth('user')
  @Get('listing/verify/:reference')
  verify(@CurrentActor() actor: Actor, @Param('reference') reference: string) {
    return this.service.verify(actor.userId, reference);
  }

  /** Where Paystack sends the customer afterwards. The app closes its web view on this URL. */
  @Get('callback')
  @Header('Content-Type', 'text/html; charset=utf-8')
  callback() {
    return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>MedShift</title>
<body style="font-family:Arial,sans-serif;display:grid;place-items:center;height:100vh;margin:0;color:#0f172a;text-align:center">
<div><h2 style="color:#0f766e">Payment submitted</h2><p>Return to the MedShift app to continue.</p></div>`;
  }

  /** Set as the webhook URL in the Paystack dashboard: <APP_URL>/payment/webhook */
  @SkipThrottle()
  @Post('webhook')
  @HttpCode(200)
  async handleWebhook(
    @Headers('x-paystack-signature') signature: string,
    @Req() req: any,
  ) {
    await this.service.handleWebhook(signature, req.rawBody);
    return { received: true };
  }
}
