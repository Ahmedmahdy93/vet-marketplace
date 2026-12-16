import { Controller, Get, HttpCode, Inject, Logger, Post } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import {
  CHECK_RUNS_REPOSITORY,
  type CheckRunsRepository,
  PROJECTION_QUEUE,
  type ProjectionQueue,
} from '../application/ports.js';
import { Projector } from '../application/projector.js';
import { SinkRelay } from '../application/sink-relay.js';
import { statusBody } from './bodies.js';
import { AnalyticsStatusResponse, ReplayResponse } from './schemas.js';

/**
 * How Analytics keeps up (architecture doc, "Analytics"): events waiting to be projected, those
 * that failed every try, the nightly checks against Orders and Commission, and the replay that
 * gives failed events another set of tries once their cause is fixed.
 */
@Controller('admin/analytics')
@ApiBearerAuth()
export class AdminAnalyticsController {
  private readonly logger = new Logger(AdminAnalyticsController.name);

  constructor(
    private readonly projector: Projector,
    private readonly sink: SinkRelay,
    @Inject(CHECK_RUNS_REPOSITORY) private readonly runs: CheckRunsRepository,
    @Inject(PROJECTION_QUEUE) private readonly queue: ProjectionQueue,
  ) {}

  @Get('status')
  @Roles('ops')
  @ApiOperation({
    summary: "Analytics' projection and nightly checks",
    description:
      'The events stored and not projected yet, those that failed every try (the newest 20 with their error), the latest run of each nightly check (the orders placed and closed the day before against Orders, store by store, and the statements of the month before against Commission, with every gap found), and the server events waiting for PostHog or refused by it.',
  })
  @ApiOkResponse({ description: 'The status.', standardSchema: AnalyticsStatusResponse })
  async status(): Promise<z.infer<typeof AnalyticsStatusResponse>> {
    const [status, runs, sink] = await Promise.all([
      this.projector.status(),
      this.runs.latestRuns(),
      this.sink.status(),
    ]);
    return statusBody(status, runs, { ...sink, enabled: this.sink.enabled });
  }

  @Post('replays')
  @Roles('admin')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Project the failed events again',
    description:
      'Gives every event that failed all its tries a fresh set and starts the projector at once. Projecting an event twice changes nothing more, so a replay is always safe; fix the cause first, or the events fail again.',
  })
  @ApiAcceptedResponse({ description: 'Replayed.', standardSchema: ReplayResponse })
  async replay(@CurrentUser() principal: Principal): Promise<z.infer<typeof ReplayResponse>> {
    const replayed = await this.projector.replayFailed();
    await this.queue.enqueue();
    this.logger.log({ msg: 'analytics replay', replayed, userId: principal.userId });
    return { replayed };
  }
}
