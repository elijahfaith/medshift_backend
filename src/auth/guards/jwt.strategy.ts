import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { PassportStrategy } from '@nestjs/passport';
import { Connection } from 'mongoose';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { jwtSecret } from '../../common/config/env';
import type { Actor } from './auth.decorator';
import { actorFromToken, type TokenPayload } from './session';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(@InjectConnection() private readonly connection: Connection) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtSecret(),
    });
  }

  validate(payload: TokenPayload): Promise<Actor> {
    return actorFromToken(this.connection, payload);
  }
}
