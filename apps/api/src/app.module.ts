import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { HealthController } from './shared/health/health.controller.js';
import { BUSINESS_MODULES } from './modules/index.js';

@Module({
  imports: [
    // Default rate limit for every route: 100 requests a minute per client.
    // Sign-in and other sensitive routes will set stricter limits.
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 100 }]),
    ...BUSINESS_MODULES,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
