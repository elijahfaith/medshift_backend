import {
  applyDecorators,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

export type Role = 'user' | 'institution' | 'admin';

export interface Actor {
  userId: string;
  email: string;
  role: Role;
  status: string;
}

/** Requires a signed-in account with one of the given roles (any role when empty). */
export const Auth = (...roles: Role[]) =>
  roles.length
    ? applyDecorators(UseGuards(JwtAuthGuard, new RolesGuard(...roles)))
    : applyDecorators(UseGuards(JwtAuthGuard));

export const CurrentActor = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): Actor =>
    ctx.switchToHttp().getRequest().user,
);

/** Admins may act on anyone; everyone else only on their own id. */
export function assertSelfOrAdmin(actor: Actor, ownerId: unknown) {
  if (actor.role !== 'admin' && actor.userId !== String(ownerId)) {
    throw new ForbiddenException('You do not have access to this resource.');
  }
}
