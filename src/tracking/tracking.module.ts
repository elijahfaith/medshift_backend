import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule } from '@nestjs/mongoose';
import { jwtSecret } from '../common/config/env';
import {
  Shift,
  ShiftSchema,
} from '../shift/schemas/shift.schema';
import { TrackingGateway } from './tracking.gateway';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Shift.name, schema: ShiftSchema },
    ]),
    JwtModule.register({
      secret: jwtSecret(),
      signOptions: { expiresIn: '7d' },
    }),
  ],
  providers: [TrackingGateway],
})
export class TrackingModule {}
