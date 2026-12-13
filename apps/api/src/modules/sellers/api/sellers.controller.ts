import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { SellerAdministration } from '../application/administration.js';
import { Sellers } from '../application/sellers.js';
import { sellerBody, statusChangeBody } from './bodies.js';
import {
  CreateSellerRequest,
  ReplaceDeliveryZonesRequest,
  SellerIdParam,
  SellerListResponse,
  SellerResponse,
  SellerStatusChangeListResponse,
  UpdateSellerRequest,
} from './schemas.js';
import { SellerScope } from './seller-scope.js';

/** The seller side: applying, the profile and the delivery zones of sellers the caller is on the team of. */
@Controller('sellers')
@ApiBearerAuth()
export class SellersController {
  constructor(
    private readonly sellers: Sellers,
    private readonly administration: SellerAdministration,
    private readonly scope: SellerScope,
  ) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Apply to sell',
    description:
      'Registers your business as a seller, pending staff approval; you become the owner of its team. Add the governorates you deliver to meanwhile. Offers can be listed once staff approve the seller.',
  })
  @ApiCreatedResponse({
    description: 'The seller, pending approval.',
    standardSchema: SellerResponse,
  })
  async create(
    @Body({ schema: CreateSellerRequest }) body: z.infer<typeof CreateSellerRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerResponse>> {
    return sellerBody(await this.sellers.create(body, principal), 'owner');
  }

  @Get()
  @ApiOperation({ summary: 'The sellers you are on the team of' })
  @ApiOkResponse({ description: 'Your sellers.', standardSchema: SellerListResponse })
  async list(@CurrentUser() principal: Principal): Promise<z.infer<typeof SellerListResponse>> {
    return {
      sellers: (await this.sellers.listMine(principal)).map((state) =>
        sellerBody(state, state.role),
      ),
    };
  }

  @Get(':sellerId')
  @ApiOperation({
    summary: 'One of your sellers',
    description: 'A seller you are not on the team of answers 404.',
  })
  @ApiOkResponse({ description: 'The seller.', standardSchema: SellerResponse })
  async get(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerResponse>> {
    const membership = await this.scope.enter(principal, sellerId);
    return sellerBody(await this.sellers.state(sellerId), membership.role);
  }

  @Patch(':sellerId')
  @ApiOperation({
    summary: 'Change the profile',
    description:
      'Owners only. Send the version you read; 409 common.version_conflict when it changed since. A closed seller cannot be changed (409 sellers.seller_closed).',
  })
  @ApiOkResponse({ description: 'The seller as it is now.', standardSchema: SellerResponse })
  async update(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: UpdateSellerRequest }) body: z.infer<typeof UpdateSellerRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerResponse>> {
    const membership = await this.scope.enter(principal, sellerId, 'owner');
    return sellerBody(await this.sellers.update(sellerId, body), membership.role);
  }

  @Put(':sellerId/delivery-zones')
  @ApiOperation({
    summary: 'Set the governorates you deliver to',
    description:
      'Owners only. The whole list at once, with how you ship to each and the fee the buyer pays; buyers in a governorate you leave out do not see your offers. 422 sellers.duplicate_delivery_zone for a governorate listed twice, sellers.unknown_region for an unknown code.',
  })
  @ApiOkResponse({ description: 'The seller with its zones.', standardSchema: SellerResponse })
  async replaceDeliveryZones(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: ReplaceDeliveryZonesRequest })
    body: z.infer<typeof ReplaceDeliveryZonesRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerResponse>> {
    const membership = await this.scope.enter(principal, sellerId, 'owner');
    return sellerBody(
      await this.sellers.replaceDeliveryZones(sellerId, body.zones, body.version),
      membership.role,
    );
  }

  @Get(':sellerId/status-changes')
  @ApiOperation({
    summary: 'The history of your status',
    description:
      'Every approval, suspension, reinstatement and closure, with the reasons staff gave.',
  })
  @ApiOkResponse({
    description: 'The steps, oldest first.',
    standardSchema: SellerStatusChangeListResponse,
  })
  async statusChanges(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SellerStatusChangeListResponse>> {
    await this.scope.enter(principal, sellerId);
    return {
      changes: (await this.administration.listStatusChanges(sellerId)).map(statusChangeBody),
    };
  }
}
