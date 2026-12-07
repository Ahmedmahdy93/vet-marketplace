import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';

/**
 * Shallow health check (`GET /v1/health`) for the load balancer and the uptime check.
 * It deliberately touches neither PostgreSQL nor Redis, so a database failover does
 * not make AWS replace every running task.
 */
@Controller('health')
@SkipThrottle()
export class HealthController {
  @Get()
  check(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
