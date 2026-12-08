import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { z } from 'zod';
import { CurrentUser, Public } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext, type Platform } from '../../../shared/context/work-context.js';
import { Consents } from '../application/consents.js';
import { ConsentChoiceRequest, ConsentsResponse, VisitorConsentRequest } from './schemas.js';

@Controller()
export class ConsentsController {
  constructor(
    private readonly consents: Consents,
    private readonly context: CurrentContext,
  ) {}

  @Public()
  @Post('consents')
  @HttpCode(204)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Record the banner choice of a visitor',
    description:
      'The web app records the choice under the id it made for the device. The same id, sent as X-Visitor-Id at sign-up or sign-in, makes the choice the user’s. A changed mind is a new record.',
  })
  @ApiNoContentResponse({ description: 'Recorded.' })
  async recordForVisitor(
    @Body({ schema: VisitorConsentRequest }) body: z.infer<typeof VisitorConsentRequest>,
  ): Promise<void> {
    const { visitorId, ...choice } = body;
    await this.consents.recordForVisitor(visitorId, choice, this.platform());
  }

  @Get('me/consents')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'The signed-in user’s current consents',
    description:
      'The latest choice per purpose from any device. A purpose without a record was never answered.',
  })
  @ApiOkResponse({ description: 'The current consents.', standardSchema: ConsentsResponse })
  async current(@CurrentUser() principal: Principal): Promise<z.infer<typeof ConsentsResponse>> {
    const records = await this.consents.currentForUser(principal.userId);
    return {
      consents: records.map((record) => ({
        purpose: record.purpose,
        granted: record.granted,
        policyVersion: record.policyVersion,
        recordedAt: record.recordedAt.toISOString(),
      })),
    };
  }

  @Post('me/consents')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Record a choice of the signed-in user',
    description: 'From the banner or the account settings. A changed mind is a new record.',
  })
  @ApiNoContentResponse({ description: 'Recorded.' })
  async recordForUser(
    @CurrentUser() principal: Principal,
    @Body({ schema: ConsentChoiceRequest }) body: z.infer<typeof ConsentChoiceRequest>,
  ): Promise<void> {
    await this.consents.recordForUser(principal, body, this.platform());
  }

  private platform(): Platform {
    return this.context.get()?.platform ?? 'web';
  }
}
