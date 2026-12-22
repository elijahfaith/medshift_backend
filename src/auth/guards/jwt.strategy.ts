import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { PassportStrategy } from '@nestjs/passport';
import { Connection, Types } from 'mongoose';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { jwtSecret } from '../../common/config/env';
import type { Actor, Role } from './auth.decorator';

const COLLECTIONS: Record<Role, string> = {
  user: 'users',
  institution: 'institutions',
  admin: 'admins',
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(@InjectConnection() private readonly connection: Connection) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtSecret(),
    });
  }

  /** Re-checks the account on every request so suspension and deletion take effect at once. */
  async validate(payload: {
    sub: string;
    email: string;
    role?: Role;
  }): Promise<Actor> {
    const collection = payload.role && COLLECTIONS[payload.role];
    if (!collection) throw new UnauthorizedException();
    const account = await this.connection
      .collection(collection)
      .findOne(
        { _id: new Types.ObjectId(payload.sub) },
        { projection: { status: 1 } },
      );
    if (!account || ['Suspended', 'Deactivated'].includes(account.status)) {
      throw new UnauthorizedException('This account is no longer active.');
    }
    return {
      userId: payload.sub,
      email: payload.email,
      role: payload.role as Role,
      status: account.status,
    };
  }
}
