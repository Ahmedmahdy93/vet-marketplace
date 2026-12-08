import { Global, Inject, Logger, Module, type OnModuleInit } from '@nestjs/common';
import { AccessTokens } from './access-tokens.js';
import { AUTH_CONFIG, authConfig, type AuthConfig } from './config.js';
import { AuthGuard } from './auth.guard.js';

/**
 * Token settings, the access-token service and the guard. AppModule registers the guard as
 * APP_GUARD after the throttler, so rate limits apply before any token work.
 */
@Global()
@Module({
  providers: [{ provide: AUTH_CONFIG, useFactory: () => authConfig() }, AccessTokens, AuthGuard],
  exports: [AUTH_CONFIG, AccessTokens, AuthGuard],
})
export class AuthModule implements OnModuleInit {
  private readonly logger = new Logger(AuthModule.name);

  constructor(@Inject(AUTH_CONFIG) private readonly config: AuthConfig) {}

  onModuleInit(): void {
    if (this.config.secretGenerated) {
      this.logger.warn({
        msg: 'AUTH_TOKEN_SECRET is not set: access tokens will stop working when this process restarts',
      });
    }
  }
}
