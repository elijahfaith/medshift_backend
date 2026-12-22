import { InjectModel } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { isValidObjectId, Model } from 'mongoose';
import type { Socket } from 'socket.io';
import { Shift, ShiftDocument } from '../shift/schemas/shift.schema';

/**
 * Live location for a filled shift. Connect with `auth: { token }`; only the hired
 * professional and the facility may join a shift's room.
 */
@WebSocketGateway({ cors: { origin: '*' } })
export class TrackingGateway implements OnGatewayConnection {
  constructor(
    @InjectModel(Shift.name) private readonly shifts: Model<ShiftDocument>,
    private readonly jwt: JwtService,
  ) {}

  handleConnection(client: Socket) {
    try {
      const { sub, role } = this.jwt.verify(client.handshake.auth?.token);
      client.data = { userId: sub, role };
    } catch {
      client.disconnect(true);
    }
  }

  @SubscribeMessage('join-shift-room')
  async joinRoom(
    @MessageBody() data: { shiftId: string },
    @ConnectedSocket() client: Socket,
  ) {
    const shift = isValidObjectId(data?.shiftId)
      ? await this.shifts.findById(data.shiftId)
      : null;
    const { userId, role } = client.data;
    const allowed =
      shift?.status === 'Filled' &&
      ((role === 'institution' && String(shift.organizationId) === userId) ||
        (role === 'user' && String(shift.assignedProfessionalId) === userId));
    if (!allowed) return { joined: false };
    await client.join(`shift_${data.shiftId}`);
    client.to(`shift_${data.shiftId}`).emit('user-joined', { role });
    return { joined: true };
  }

  @SubscribeMessage('location-update')
  locationUpdate(
    @MessageBody()
    data: { shiftId: string; lat: number; lng: number; heading?: number },
    @ConnectedSocket() client: Socket,
  ) {
    const room = `shift_${data?.shiftId}`;
    if (client.data.role !== 'user' || !client.rooms.has(room)) return;
    client.to(room).emit('professional-location', {
      lat: data.lat,
      lng: data.lng,
      heading: data.heading,
      timestamp: new Date().toISOString(),
    });
  }
}
