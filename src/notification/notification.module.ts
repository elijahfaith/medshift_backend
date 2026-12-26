import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Institution,
  InstitutionSchema,
} from '../auth/institution/schemas/institution.schema';
import { User, UserSchema } from '../auth/user/schemas/user.schema';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';
import { PushService } from './push.service';
import { Device, DeviceSchema } from './schemas/device.schema';
import {
  Broadcast,
  BroadcastSchema,
  Notification,
  NotificationSchema,
} from './schemas/notification.schema';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Notification.name, schema: NotificationSchema },
      { name: Broadcast.name, schema: BroadcastSchema },
      { name: Device.name, schema: DeviceSchema },
      { name: User.name, schema: UserSchema },
      { name: Institution.name, schema: InstitutionSchema },
    ]),
  ],
  controllers: [NotificationController],
  providers: [NotificationService, PushService],
  exports: [NotificationService, PushService],
})
export class NotificationModule {}
