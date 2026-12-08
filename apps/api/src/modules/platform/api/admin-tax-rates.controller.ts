import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { Percent } from '@vet/money';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { TaxRates } from '../application/tax-rates.js';
import { cairoDate, rateOn, type TaxRate } from '../domain/tax-rate.js';
import { AddTaxRateRequest, TaxRateListResponse, TaxRateResponse } from './schemas.js';

function body(rate: TaxRate): z.infer<typeof TaxRateResponse> {
  return {
    id: rate.id,
    taxCategory: rate.taxCategory,
    vatPercent: rate.vatPercent.toJSON(),
    startsAt: rate.startsAt,
    endsAt: rate.endsAt,
    createdAt: rate.createdAt.toISOString(),
    createdBy: rate.createdBy,
  };
}

@Controller('admin/tax-rates')
@ApiBearerAuth()
export class AdminTaxRatesController {
  constructor(private readonly taxRates: TaxRates) {}

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: 'VAT rates per tax category',
    description:
      "Every period of every tax category, and each category's rate today. Catalog gives each product a tax category; checkout copies the percent of the order's day onto every line.",
  })
  @ApiOkResponse({
    description: 'The categories and their periods.',
    standardSchema: TaxRateListResponse,
  })
  async list(): Promise<z.infer<typeof TaxRateListResponse>> {
    const rates = await this.taxRates.list();
    const today = cairoDate();
    return {
      categories: this.taxRates.categories().map((taxCategory) => ({
        taxCategory,
        currentPercent: rateOn(rates, taxCategory, today)?.vatPercent.toJSON() ?? null,
      })),
      rates: rates.map(body),
    };
  }

  @Post()
  @HttpCode(201)
  @Roles('admin')
  @ApiOperation({
    summary: 'Add a VAT rate from a date',
    description:
      'Starts a new period for the category; its current period ends the day before. The start must come after the current period began (422 platform.tax_rate_not_later). Recorded in the audit log with the admin as its actor. Orders keep the percent they were placed with.',
  })
  @ApiCreatedResponse({ description: 'The new period.', standardSchema: TaxRateResponse })
  async add(
    @Body({ schema: AddTaxRateRequest }) request: z.infer<typeof AddTaxRateRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof TaxRateResponse>> {
    return body(
      await this.taxRates.add(
        {
          taxCategory: request.taxCategory,
          vatPercent: Percent.of(request.vatPercent),
          startsAt: request.startsAt,
        },
        principal.userId,
      ),
    );
  }
}
