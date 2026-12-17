import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DomainError } from '@vet/contracts';
import { PinoLogger } from 'nestjs-pino';
import { CurrentContext } from '../context/work-context.js';
import { AccessTokens } from './access-tokens.js';
import type { RequestWithPrincipal } from './decorators.js';
import { roleAllows } from './principal.js';
import { accessOf } from './route-access.js';

/**
 * Checks the bearer token on every route that is not `@Public()`, puts the principal on the
 * request and in the work context (so events name their actor), and adds `userId` to every
 * log line of the request. Then checks `@Roles()`. Who may call what is `accessOf`, which the
 * OpenAPI document states per operation as `x-access`.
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
    const access = accessOf(this.reflector, [context.getHandler(), context.getClass()]);
    if (access === 'public') return true;
    const request = context.switchToHttp().getRequest<RequestWithPrincipal>();
    const principal = await this.tokens.verify(bearerToken(request));
    request.principal = principal;
    this.context.setActor({ userId: principal.userId });
    this.logger.assign({ userId: principal.userId });

    if (access !== 'signed-in' && !roleAllows(principal.roles, access)) {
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
