import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Principal, StaffRole } from './principal.js';

export const IS_PUBLIC = 'auth:public';
export const REQUIRED_ROLE = 'auth:role';

/** A route anyone may call without a token: sign-in, sign-up, the catalog, health. */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC, true);

/** A staff route: `/v1/admin/...` and ops tooling. `admin` satisfies `ops`. */
export const Roles = (role: StaffRole): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUIRED_ROLE, role);

export interface RequestWithPrincipal extends Request {
  principal?: Principal;
}

/** The signed-in user, as the AuthGuard left it on the request. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const principal = context.switchToHttp().getRequest<RequestWithPrincipal>().principal;
  // The guard runs before any handler that is not @Public, so this only guards a programming error.
  if (principal === undefined) throw new UnauthorizedException();
  return principal;
});
