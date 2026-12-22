import { UnauthorizedException } from '@nestjs/common';
import { Connection, Types } from 'mongoose';
import type { Actor, Role } from './auth.decorator';

const COLLECTIONS: Record<Role, string> = {
  user: 'users',
  institution: 'institutions',
  admin: 'admins',
};

export interface TokenPayload {
  sub: string;
  email: string;
  role?: Role;
  /** When the token was issued, in seconds. */
  iat?: number;
}

/**
 * Re-checks the account behind a token, so suspension, deletion and a new password
 * take effect at once instead of when the token expires.
 */
export async function actorFromToken(
  connection: Connection,
  payload: TokenPayload,
): Promise<Actor> {
  const collection = payload.role && COLLECTIONS[payload.role];
  if (!collection) throw new UnauthorizedException();
  const account = await connection
    .collection(collection)
    .findOne(
      { _id: new Types.ObjectId(payload.sub) },
      { projection: { status: 1, passwordChangedAt: 1 } },
    );
  if (!account || ['Suspended', 'Deactivated'].includes(account.status)) {
    throw new UnauthorizedException('This account is no longer active.');
  }
  const changedAt: Date | undefined = account.passwordChangedAt;
  if (
    changedAt &&
    (payload.iat ?? 0) < Math.floor(changedAt.getTime() / 1000)
  ) {
    throw new UnauthorizedException(
      'Your password was changed. Please sign in again.',
    );
  }
  return {
    userId: payload.sub,
    email: payload.email,
    role: payload.role as Role,
    status: account.status,
  };
}
