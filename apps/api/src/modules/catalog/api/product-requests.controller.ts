import { Body, Controller, Get, HttpCode, Inject, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { DomainError } from '@vet/contracts';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { LANGUAGE_DIRECTORY, type LanguageDirectory } from '../application/ports.js';
import { type ApprovalTarget, ProductRequests } from '../application/product-requests.js';
import { ProductViews } from './product-views.js';
import { SellerRequestScope } from './request-scope.js';
import { type ProductRequestBody, ProductRequestViews } from './request-views.js';
import {
  AdminProductRequestListQuery,
  ApproveProductRequestRequest,
  ApproveProductRequestResponse,
  CreateProductRequestRequest,
  ProductRequestIdParam,
  ProductRequestListResponse,
  ProductRequestResponse,
  ProductVersionRequest,
  RejectProductRequestRequest,
  SellerIdParam,
  SellerProductRequestListQuery,
} from './schemas.js';

type ListBody = z.infer<typeof ProductRequestListResponse>;

/**
 * A seller's product requests (spec, "Catalog": sellers request a product that is missing). The
 * team asks in its own words, follows the answer, and may take an open request back.
 */
@Controller('sellers/:sellerId/product-requests')
@ApiBearerAuth()
export class SellerProductRequestsController {
  constructor(
    private readonly requests: ProductRequests,
    private readonly views: ProductRequestViews,
    private readonly scope: SellerRequestScope,
  ) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Ask for a product the catalog does not have',
    description:
      "Any member of the seller's team (404 for anyone else). Describe the product as printed on the pack; the language of the text is detected and kept. Photos are product_image uploads sent by key (422 catalog.request_image_upload_missing when nothing was uploaded under one). Staff answer by approving the request, naming the product it became, or rejecting it with a reason. Publishes catalog.ProductRequestSubmitted.",
  })
  @ApiCreatedResponse({ description: 'The request.', standardSchema: ProductRequestResponse })
  async submit(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Body({ schema: CreateProductRequestRequest })
    body: z.infer<typeof CreateProductRequestRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<ProductRequestBody> {
    await this.scope.enter(principal, sellerId);
    return this.views.body(await this.requests.submit(sellerId, body, principal.userId));
  }

  @Get()
  @ApiOperation({
    summary: "List the seller's product requests",
    description: 'Newest first; filter by status. Page with nextCursor.',
  })
  @ApiOkResponse({ description: 'A page of requests.', standardSchema: ProductRequestListResponse })
  async list(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Query({ schema: SellerProductRequestListQuery })
    query: z.infer<typeof SellerProductRequestListQuery>,
    @CurrentUser() principal: Principal,
  ): Promise<ListBody> {
    await this.scope.enter(principal, sellerId);
    const page = await this.requests.list({ ...query, sellerId });
    return { requests: await this.views.bodies(page.requests), nextCursor: page.nextCursor };
  }

  @Get(':id')
  @ApiOperation({ summary: 'One product request of the seller' })
  @ApiOkResponse({ description: 'The request.', standardSchema: ProductRequestResponse })
  async get(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('id', { schema: ProductRequestIdParam }) id: string,
    @CurrentUser() principal: Principal,
  ): Promise<ProductRequestBody> {
    await this.scope.enter(principal, sellerId);
    return this.views.body(await this.requests.getForSeller(sellerId, id));
  }

  @Post(':id/withdraw')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Take an open request back',
    description:
      'Send the version you read (409 common.version_conflict when it changed since). 409 catalog.request_not_open once staff decided.',
  })
  @ApiOkResponse({ description: 'The request, withdrawn.', standardSchema: ProductRequestResponse })
  async withdraw(
    @Param('sellerId', { schema: SellerIdParam }) sellerId: string,
    @Param('id', { schema: ProductRequestIdParam }) id: string,
    @Body({ schema: ProductVersionRequest }) body: z.infer<typeof ProductVersionRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<ProductRequestBody> {
    await this.scope.enter(principal, sellerId);
    return this.views.body(await this.requests.withdraw(sellerId, id, body.version));
  }
}

/** The staff queue of product requests: read them, approve them as a product or a new draft, or reject them. */
@Controller('admin/catalog/product-requests')
@ApiBearerAuth()
export class AdminProductRequestsController {
  constructor(
    private readonly requests: ProductRequests,
    private readonly views: ProductRequestViews,
    private readonly products: ProductViews,
    @Inject(LANGUAGE_DIRECTORY) private readonly languages: LanguageDirectory,
  ) {}

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: 'List product requests',
    description: "Every seller's, newest first; filter by status or seller. Page with nextCursor.",
  })
  @ApiOkResponse({ description: 'A page of requests.', standardSchema: ProductRequestListResponse })
  async list(
    @Query({ schema: AdminProductRequestListQuery })
    query: z.infer<typeof AdminProductRequestListQuery>,
  ): Promise<ListBody> {
    const page = await this.requests.list(query);
    return { requests: await this.views.bodies(page.requests), nextCursor: page.nextCursor };
  }

  @Get(':id')
  @Roles('ops')
  @ApiOperation({ summary: 'One product request' })
  @ApiOkResponse({ description: 'The request.', standardSchema: ProductRequestResponse })
  async get(
    @Param('id', { schema: ProductRequestIdParam }) id: string,
  ): Promise<ProductRequestBody> {
    return this.views.body(await this.requests.get(id));
  }

  @Post(':id/approve')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Approve a product request',
    description:
      "Either name the product the request is about (productId; 422 catalog.unknown_reference for an unknown one) or send the product to create from it as a draft, which takes the request's photos as its images; publish the draft separately once it is complete. Send the version you read. 409 catalog.request_not_open once decided or withdrawn. Publishes catalog.ProductRequestDecided and an audit entry.",
  })
  @ApiOkResponse({
    description: 'The request and the product.',
    standardSchema: ApproveProductRequestResponse,
  })
  async approve(
    @Param('id', { schema: ProductRequestIdParam }) id: string,
    @Body({ schema: ApproveProductRequestRequest })
    body: z.infer<typeof ApproveProductRequestRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ApproveProductRequestResponse>> {
    let target: ApprovalTarget;
    if (body.product !== undefined) target = { product: body.product };
    else if (body.productId !== undefined) target = { productId: body.productId };
    else {
      throw new DomainError('common.validation_failed', { count: 1 }, [
        { pointer: '/productId', code: 'validation.required' },
      ]);
    }
    const result = await this.requests.approve(id, target, body.version, principal.userId);
    const { required } = await this.languages.snapshot();
    return {
      request: await this.views.body(result.request),
      product: await this.products.admin(result.product, required),
    };
  }

  @Post(':id/reject')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Reject a product request',
    description:
      'With a reason the seller reads. Send the version you read. 409 catalog.request_not_open once decided or withdrawn. Publishes catalog.ProductRequestDecided and an audit entry.',
  })
  @ApiOkResponse({ description: 'The request, rejected.', standardSchema: ProductRequestResponse })
  async reject(
    @Param('id', { schema: ProductRequestIdParam }) id: string,
    @Body({ schema: RejectProductRequestRequest })
    body: z.infer<typeof RejectProductRequestRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<ProductRequestBody> {
    return this.views.body(
      await this.requests.reject(id, body.reason, body.version, principal.userId),
    );
  }
}
