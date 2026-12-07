import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DomainError } from '@vet/contracts';
import { PinoLogger } from 'nestjs-pino';
import { CurrentContext } from '../context/work-context.js';
import { AccessTokens } from './access-tokens.js';
import { IS_PUBLIC, REQUIRED_ROLE, type RequestWithPrincipal } from './decorators.js';
import { roleAllows, type StaffRole } from './principal.js';

/**
 * Checks the bearer token on every route that is not `@Public()`, puts the principal on the
 * request and in the work context (so events name their actor), and adds `userId` to every
 * log line of the request. Then checks `@Roles()`.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: AccessTokens,
    private readonly context: CurrentContext,
    private readonly logger: PinoLogger,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, targets) === true) {
      return true;
    }
    const request = context.switchToHttp().getRequest<RequestWithPrincipal>();
    const principal = await this.tokens.verify(bearerToken(request));
    request.principal = principal;
    this.context.setActor({ userId: principal.userId });
    this.logger.assign({ userId: principal.userId });

    const required = this.reflector.getAllAndOverride<StaffRole | undefined>(
      REQUIRED_ROLE,
      targets,
    );
    if (required !== undefined && !roleAllows(principal.roles, required)) {
      throw new DomainError('common.forbidden');
    }
    return true;
  }
}

function bearerToken(request: RequestWithPrincipal): string {
  const header = request.header('authorization');
  if (header === undefined) throw new DomainError('common.unauthenticated');
  const [scheme, token, ...rest] = header.trim().split(/\s+/);
  if (scheme?.toLowerCase() !== 'bearer' || token === undefined || rest.length > 0) {
    throw new DomainError('common.unauthenticated');
  }
  return token;
}
