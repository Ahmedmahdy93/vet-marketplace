import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/decorators.js';
import { z } from 'zod';

const HealthStatus = z.object({ status: z.literal('ok') });

/**
 * Shallow health check (`GET /v1/health`) for the load balancer and the uptime check.
 * It deliberately touches neither PostgreSQL nor Redis, so a database failover does
 * not make AWS replace every running task.
 */
@Controller('health')
@Public()
@SkipThrottle()
export class HealthController {
  @Get()
  @ApiOkResponse({ description: 'The API process is up.', standardSchema: HealthStatus })
  check(): z.infer<typeof HealthStatus> {
    return { status: 'ok' };
  }
}
