import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { Percent } from '@vet/money';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { CommissionTerms } from '../application/commission-terms.js';
import { agreementBody, promoPeriodBody, termsBody } from './bodies.js';
import { CommissionScope } from './commission-scope.js';
import {
  AddPromoPeriodRequest,
  CommissionAgreementResponse,
  CommissionPromoPeriodResponse,
  CommissionTermsResponse,
  PeriodIdParam,
  SellerIdParam,
  SetAgreementRequest,
} from './schemas.js';

/** The staff side of a seller's commission: ops read the terms, admins set and end them. */
@Controller('admin/sellers/:sellerId/commission')
@ApiBearerAuth()
export class AdminCommissionController {
  constructor(
    private readonly terms: CommissionTerms,
    private readonly scope: CommissionScope,
  ) {}

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: "A seller's commission terms",
    description:
      'Every agreement and promo period the seller ever had, latest first, and the percent in effect now for a product with no category agreement. Rows are history: an ended one keeps its end, a withdrawn one ends where it starts.',
  })
  @ApiOkResponse({ description: 'The terms.', standardSchema: CommissionTermsResponse })
  async view(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
  ): Promise<z.infer<typeof CommissionTermsResponse>> {
    this.scope.asStaff(sellerId);
    return termsBody(await this.terms.view(sellerId));
  }

  @Post('agreements')
  @HttpCode(201)
  @Roles('admin')
  @ApiOperation({
    summary: 'Set a commission percent',
    description:
      "For one category (and the categories under it) or for all categories, from now or a later time. The agreement in effect then ends there, agreements planned after it are withdrawn, and the new one is open-ended. Orders already placed keep their percent. 422 commission.start_in_past for a start behind now, 422 commission.unknown_category for a category that is not live. The seller's percent is audited.",
  })
  @ApiCreatedResponse({
    description: 'The agreement.',
    standardSchema: CommissionAgreementResponse,
  })
  async setAgreement(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: SetAgreementRequest }) body: z.infer<typeof SetAgreementRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof CommissionAgreementResponse>> {
    this.scope.asStaff(sellerId);
    const agreement = await this.terms.setAgreement(
      sellerId,
      {
        categoryId: body.categoryId,
        commissionPercent: Percent.of(body.commissionPercent),
        startsAt: body.startsAt === undefined ? null : new Date(body.startsAt),
        reason: body.reason,
      },
      principal.userId,
    );
    return agreementBody(agreement);
  }

  @Post('agreements/:periodId/end')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'End an agreement',
    description:
      "Ends it now, or withdraws it when it has not begun; the category's parent, the all-categories agreement or the platform default applies from then on. 409 commission.period_closed once it is over.",
  })
  @ApiOkResponse({
    description: 'The agreement, ended.',
    standardSchema: CommissionAgreementResponse,
  })
  async endAgreement(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('periodId', { schema: PeriodIdParam }) periodId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof CommissionAgreementResponse>> {
    this.scope.asStaff(sellerId);
    return agreementBody(await this.terms.endAgreement(sellerId, periodId, principal.userId));
  }

  @Post('promo-periods')
  @HttpCode(201)
  @Roles('admin')
  @ApiOperation({
    summary: 'Add a promo period',
    description:
      'A percent (0% unless given) that replaces every agreement of the seller between two times. The promo in effect at its start ends there and promos planned inside it are withdrawn. 422 commission.end_before_start unless the end lies after the start.',
  })
  @ApiCreatedResponse({
    description: 'The promo period.',
    standardSchema: CommissionPromoPeriodResponse,
  })
  async addPromoPeriod(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: AddPromoPeriodRequest }) body: z.infer<typeof AddPromoPeriodRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof CommissionPromoPeriodResponse>> {
    this.scope.asStaff(sellerId);
    const period = await this.terms.addPromoPeriod(
      sellerId,
      {
        commissionPercent: Percent.of(body.commissionPercent),
        startsAt: body.startsAt === undefined ? null : new Date(body.startsAt),
        endsAt: new Date(body.endsAt),
        reason: body.reason,
      },
      principal.userId,
    );
    return promoPeriodBody(period);
  }

  @Post('promo-periods/:periodId/end')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'End a promo period',
    description:
      "Ends it now, or withdraws it when it has not begun; the seller's agreements apply from then on. 409 commission.period_closed once it is over.",
  })
  @ApiOkResponse({
    description: 'The promo period, ended.',
    standardSchema: CommissionPromoPeriodResponse,
  })
  async endPromoPeriod(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('periodId', { schema: PeriodIdParam }) periodId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof CommissionPromoPeriodResponse>> {
    this.scope.asStaff(sellerId);
    return promoPeriodBody(await this.terms.endPromoPeriod(sellerId, periodId, principal.userId));
  }
}
