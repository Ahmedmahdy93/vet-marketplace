import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { LANGUAGE_DIRECTORY, type LanguageDirectory } from '../application/ports.js';
import { CatalogProducts } from '../application/products.js';
import type { Product } from '../domain/product.js';
import { type AdminProductBody, ProductViews } from './product-views.js';
import {
  AdminProductListQuery,
  AdminProductListResponse,
  AdminProductResponse,
  AttachProductImageRequest,
  CreateProductRequest,
  MergeProductRequest,
  ProductIdParam,
  ProductMergeResponse,
  ProductVersionRequest,
  ReorderProductImagesRequest,
  UpdateProductRequest,
} from './schemas.js';

/**
 * The catalog editor's products: every language side by side, the lists that describe a
 * product, its images, and the publish switch (architecture doc, "Admin editing").
 */
@Controller('admin/catalog/products')
@ApiBearerAuth()
export class AdminProductsController {
  constructor(
    private readonly products: CatalogProducts,
    private readonly views: ProductViews,
    @Inject(LANGUAGE_DIRECTORY) private readonly languages: LanguageDirectory,
  ) {}

  private async body(product: Product): Promise<AdminProductBody> {
    const { required } = await this.languages.snapshot();
    return this.views.admin(product, required);
  }

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: 'List products',
    description:
      'Every product, newest first, with its text in every language, what it still lacks to be published, and its images. Filter by status, category, brand, manufacturer, species, a missing language, or a piece of a name or a barcode. Page with nextCursor.',
  })
  @ApiOkResponse({ description: 'A page of products.', standardSchema: AdminProductListResponse })
  async list(
    @Query({ schema: AdminProductListQuery }) query: z.infer<typeof AdminProductListQuery>,
  ): Promise<z.infer<typeof AdminProductListResponse>> {
    const { required } = await this.languages.snapshot();
    const page = await this.products.list({
      includeDeleted: query.includeDeleted ?? false,
      status: query.status,
      categoryIds: query.categoryId === undefined ? undefined : [query.categoryId],
      brandId: query.brandId,
      manufacturerId: query.manufacturerId,
      speciesCode: query.speciesCode,
      missingLanguage: query.missingLanguage,
      q: query.q,
      ids: query.ids,
      cursor: query.cursor,
      limit: query.limit,
    });
    return {
      products: await Promise.all(
        page.products.map((product) => this.views.admin(product, required)),
      ),
      nextCursor: page.nextCursor,
    };
  }

  @Post()
  @HttpCode(201)
  @Roles('admin')
  @ApiOperation({
    summary: 'Create a product',
    description:
      'As a draft, with its text in one or more languages (422 catalog.translation_required without any). Each translation gets an address from its name unless one is given; an address another product has or once had answers 409 catalog.slug_taken. The category, brand, manufacturer, pack unit, species, ingredients and tax category must exist (422 catalog.unknown_reference, naming the field). A barcode another live product has answers 409 catalog.barcode_taken. Publishes catalog.ProductUpdated and an audit entry.',
  })
  @ApiCreatedResponse({ description: 'The product.', standardSchema: AdminProductResponse })
  async create(
    @Body({ schema: CreateProductRequest }) body: z.infer<typeof CreateProductRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<AdminProductBody> {
    return this.body(await this.products.create(body, principal.userId));
  }

  @Get(':id')
  @Roles('ops')
  @ApiOperation({
    summary: 'One product',
    description: 'A deleted product is returned with deletedAt set.',
  })
  @ApiOkResponse({ description: 'The product.', standardSchema: AdminProductResponse })
  async get(@Param('id', { schema: ProductIdParam }) id: string): Promise<AdminProductBody> {
    return this.body(await this.products.get(id));
  }

  @Put(':id')
  @Roles('admin')
  @ApiOperation({
    summary: 'Change a product',
    description:
      'Send the version you read; 409 common.version_conflict when it changed since. Languages in translations are written, the rest keep their text; a translation keeps its address unless a new one is sent, so links stay valid, and every address ever used keeps redirecting. speciesCodes and ingredients replace their lists when given. A published product must keep what publishing needs (422 catalog.publish_incomplete lists the gaps). A change that alters nothing is a no-op.',
  })
  @ApiOkResponse({ description: 'The product as it is now.', standardSchema: AdminProductResponse })
  async update(
    @Param('id', { schema: ProductIdParam }) id: string,
    @Body({ schema: UpdateProductRequest }) body: z.infer<typeof UpdateProductRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<AdminProductBody> {
    const { version, ...changes } = body;
    return this.body(await this.products.update(id, changes, version, principal.userId));
  }

  @Post(':id/publish')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Publish a product',
    description:
      'Makes it visible to buyers once it has a name, address and description in every required language and a pack size; otherwise 422 catalog.publish_incomplete lists each missing field by JSON pointer. Publishes catalog.ProductPublished and an audit entry.',
  })
  @ApiOkResponse({ description: 'The product, published.', standardSchema: AdminProductResponse })
  async publish(
    @Param('id', { schema: ProductIdParam }) id: string,
    @Body({ schema: ProductVersionRequest }) body: z.infer<typeof ProductVersionRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<AdminProductBody> {
    return this.body(await this.products.publishProduct(id, body.version, principal.userId));
  }

  @Post(':id/unpublish')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Unpublish a product',
    description:
      'Takes it off the storefront; its addresses keep redirecting once it is back. 409 catalog.not_published while it is a draft.',
  })
  @ApiOkResponse({
    description: 'The product, a draft again.',
    standardSchema: AdminProductResponse,
  })
  async unpublish(
    @Param('id', { schema: ProductIdParam }) id: string,
    @Body({ schema: ProductVersionRequest }) body: z.infer<typeof ProductVersionRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<AdminProductBody> {
    return this.body(await this.products.unpublishProduct(id, body.version, principal.userId));
  }

  @Post(':id/merge')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Merge a duplicate into this product',
    description:
      'This product stays and takes from the duplicate only what it lacks: a barcode, a brand, a manufacturer, a pack size, a description, a whole language, species, ingredients and images up to the limit. Every address the duplicate ever had now leads here; its offers move here (a seller with offers on both keeps the one here); search drops it. The duplicate ends deleted with mergedIntoId set. Send both versions as read (409 common.version_conflict). 422 catalog.merge_same_product for one product twice; 409 catalog.merge_target_draft when the duplicate is published and this product is not, since buyers would lose the page. Publishes catalog.ProductMerged, catalog.ProductUpdated and audit entries for both.',
  })
  @ApiOkResponse({
    description: 'Both products as they are now.',
    standardSchema: ProductMergeResponse,
  })
  async merge(
    @Param('id', { schema: ProductIdParam }) id: string,
    @Body({ schema: MergeProductRequest }) body: z.infer<typeof MergeProductRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof ProductMergeResponse>> {
    const result = await this.products.merge(
      id,
      body.duplicateId,
      { survivor: body.version, duplicate: body.duplicateVersion },
      principal.userId,
    );
    return { product: await this.body(result.product), merged: await this.body(result.merged) };
  }

  @Delete(':id')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Delete a product',
    description:
      'Marks it deleted and hides it from buyers; its rows, addresses and images stay, since offers and order lines may point at it.',
  })
  @ApiOkResponse({
    description: 'The product as it was, with deletedAt.',
    standardSchema: AdminProductResponse,
  })
  async remove(
    @Param('id', { schema: ProductIdParam }) id: string,
    @CurrentUser() principal: Principal,
  ): Promise<AdminProductBody> {
    return this.body(await this.products.remove(id, principal.userId));
  }

  @Post(':id/images')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Attach an image',
    description:
      'Upload the file with POST /v1/uploads (kind product_image) first, then send its key; it becomes the last image (422 catalog.image_upload_missing when nothing was uploaded under the key, 422 catalog.too_many_images past the limit). The product gets a new version.',
  })
  @ApiOkResponse({
    description: 'The product with its images.',
    standardSchema: AdminProductResponse,
  })
  async attachImage(
    @Param('id', { schema: ProductIdParam }) id: string,
    @Body({ schema: AttachProductImageRequest }) body: z.infer<typeof AttachProductImageRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<AdminProductBody> {
    return this.body(await this.products.addImage(id, body.uploadKey, principal.userId));
  }

  @Put(':id/images')
  @Roles('admin')
  @ApiOperation({
    summary: 'Reorder the images',
    description:
      'Every image id of the product, once each, in the new order; the first is the main image.',
  })
  @ApiOkResponse({
    description: 'The product with its images.',
    standardSchema: AdminProductResponse,
  })
  async reorderImages(
    @Param('id', { schema: ProductIdParam }) id: string,
    @Body({ schema: ReorderProductImagesRequest })
    body: z.infer<typeof ReorderProductImagesRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<AdminProductBody> {
    return this.body(await this.products.reorderImages(id, body.imageIds, principal.userId));
  }

  @Delete(':id/images/:imageId')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Remove an image',
    description: 'Removes the image and deletes its file.',
  })
  @ApiOkResponse({
    description: 'The product with its images.',
    standardSchema: AdminProductResponse,
  })
  async removeImage(
    @Param('id', { schema: ProductIdParam }) id: string,
    @Param('imageId', { schema: ProductIdParam }) imageId: string,
    @CurrentUser() principal: Principal,
  ): Promise<AdminProductBody> {
    return this.body(await this.products.removeImage(id, imageId, principal.userId));
  }
}
