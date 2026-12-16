import { Body, Controller, Headers, HttpCode, Logger, Post } from '@nestjs/common';
import { ApiNoContentResponse, ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { z } from 'zod';
import { Public } from '../../../shared/auth/decorators.js';
import { ProductViews } from '../application/product-views.js';
import { ProductViewRequest } from './schemas.js';

/** Sixty views a minute from one address: a person browsing never comes close. */
const VIEW_LIMIT = { default: { limit: 60, ttl: 60_000 } };

/**
 * The product-view beacon (architecture doc, "Analytics": `POST /v1/product-views` is anonymous,
 * reads and sets no cookies or tokens, is rate limited and drops known bots). The path avoids the
 * words ad blockers match.
 */
@Controller('product-views')
export class ProductViewsController {
  private readonly logger = new Logger(ProductViewsController.name);

  constructor(private readonly views: ProductViews) {}

  @Public()
  @Post()
  @HttpCode(204)
  @Throttle(VIEW_LIMIT)
  @ApiOperation({
    summary: 'Count a view of a product page',
    description:
      'Send once per product page shown, without a token or cookies. Counts one view of the product on the Cairo day; nothing about the visitor is kept, so it needs no consent. Known bots are dropped with the same answer. Views reach the reports within five minutes.',
  })
  @ApiNoContentResponse({ description: 'Received.' })
  async record(
    @Body({ schema: ProductViewRequest }) body: z.infer<typeof ProductViewRequest>,
    @Headers('user-agent') userAgent: string | undefined,
  ): Promise<void> {
    const outcome = await this.views.record(body.productId, userAgent);
    if (outcome === 'not_counted') this.logger.warn({ msg: 'product view not counted' });
  }
}
