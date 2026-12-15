import { Controller, Get, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { CommissionTerms } from '../application/commission-terms.js';
import { termsBody } from './bodies.js';
import { CommissionScope } from './commission-scope.js';
import { CommissionTermsResponse, SellerIdParam } from './schemas.js';

/** The seller side: the whole team reads the commission the platform keeps of the store's sales. */
@Controller('sellers/:sellerId/commission')
@ApiBearerAuth()
export class SellerCommissionController {
  constructor(
    private readonly terms: CommissionTerms,
    private readonly scope: CommissionScope,
  ) {}

  @Get()
  @ApiOperation({
    summary: "Your store's commission terms",
    description:
      'The agreements and promo periods of a store you are on the team of, latest first, and the percent in effect now for a product with no category agreement. Staff set them; ask them about a change.',
  })
  @ApiOkResponse({ description: 'The terms.', standardSchema: CommissionTermsResponse })
  async view(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof CommissionTermsResponse>> {
    await this.scope.enter(principal, sellerId);
    return termsBody(await this.terms.view(sellerId));
  }
}
