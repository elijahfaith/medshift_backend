import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  EscrowPayment,
  EscrowPaymentSchema,
} from '../payment/schemas/payment.schema';
import {
  ListingPayment,
  ListingPaymentSchema,
} from '../payment/schemas/listing-payment.schema';
import {
  SystemConfig,
  SystemConfigSchema,
} from '../payment/schemas/config.schema';
import {
  Timesheet,
  TimesheetSchema,
} from '../timesheet/schemas/timesheet.schema';
import {
  User,
  UserSchema,
} from '../auth/user/schemas/user.schema';
import { PaystackController } from './paystack.controller';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';
import { PaystackService } from './paystack.service';
import { WalletModule } from '../wallet/wallet.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: EscrowPayment.name, schema: EscrowPaymentSchema },
      { name: ListingPayment.name, schema: ListingPaymentSchema },
      { name: SystemConfig.name, schema: SystemConfigSchema },
      { name: Timesheet.name, schema: TimesheetSchema },
      { name: User.name, schema: UserSchema },
    ]),
    WalletModule,
  ],
  controllers: [PaystackController, PaymentController],
  providers: [PaymentService, PaystackService],
  exports: [PaymentService],
})
export class PaymentModule {}
