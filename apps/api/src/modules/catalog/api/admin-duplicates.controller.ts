import { Controller, Delete, Get, HttpCode, Inject, Param, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { pickTranslation } from '@vet/i18n';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { ProductDuplicates } from '../application/duplicates.js';
import {
  IMAGE_URLS,
  type ImageUrls,
  LANGUAGE_DIRECTORY,
  type LanguageDirectory,
} from '../application/ports.js';
import type { Product } from '../domain/product.js';
import {
  DuplicateListQuery,
  DuplicateListResponse,
  type DuplicateProductResponse,
  ProductIdParam,
} from './schemas.js';

type DuplicateProductBody = z.infer<typeof DuplicateProductResponse>;

/**
 * The duplicate finder for staff (spec, "Admin and operations": merge duplicates): pairs of
 * live products that look like one, to merge with POST /v1/admin/catalog/products/{id}/merge or
 * to dismiss as two products.
 */
@Controller('admin/catalog/duplicates')
@ApiBearerAuth()
export class AdminDuplicatesController {
  constructor(
    private readonly duplicates: ProductDuplicates,
    @Inject(LANGUAGE_DIRECTORY) private readonly languages: LanguageDirectory,
    @Inject(IMAGE_URLS) private readonly imageUrls: ImageUrls,
    private readonly context: CurrentContext,
  ) {}

  private async product(product: Product, order: readonly string[]): Promise<DuplicateProductBody> {
    const translation = pickTranslation(product.translations, order);
    const [main] = product.images;
    return {
      id: product.id,
      name: translation?.name ?? '',
      language: translation?.languageCode ?? order[0] ?? 'ar',
      status: product.status,
      barcode: product.barcode,
      categoryId: product.categoryId,
      brandId: product.brandId,
      packQuantity: product.packQuantity,
      packUnitCode: product.packUnitCode,
      image: main === undefined ? null : await this.imageUrls.url(main.storageKey),
      version: product.version,
      createdAt: product.createdAt.toISOString(),
    };
  }

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: 'List pairs of products that may be one',
    description:
      'Two live products whose names in one language are the same or close, scored by that closeness plus what else they share: brand, pack size, category. Best score first; names in the response language. Pairs staff dismissed are left out. Merge a pair with POST /v1/admin/catalog/products/{id}/merge, sending the other as the duplicate.',
  })
  @ApiOkResponse({ description: 'A page of pairs.', standardSchema: DuplicateListResponse })
  async list(
    @Query({ schema: DuplicateListQuery }) query: z.infer<typeof DuplicateListQuery>,
  ): Promise<z.infer<typeof DuplicateListResponse>> {
    const order = await this.languages.order(this.context.get()?.language ?? 'ar');
    const page = await this.duplicates.list(query);
    return {
      pairs: await Promise.all(
        page.pairs.map(async (pair) => ({
          product: await this.product(pair.product, order),
          other: await this.product(pair.other, order),
          score: pair.score,
          reasons: [...pair.reasons],
        })),
      ),
      total: page.total,
      page: query.page,
      limit: query.limit,
    };
  }

  @Put('dismissals/:productId/:otherId')
  @HttpCode(204)
  @Roles('admin')
  @ApiOperation({
    summary: 'Dismiss a pair as two different products',
    description:
      'The finder stops listing the pair, in either order, until the dismissal is deleted. Audited.',
  })
  @ApiNoContentResponse({ description: 'Dismissed.' })
  async dismiss(
    @Param('productId', { schema: ProductIdParam }) productId: string,
    @Param('otherId', { schema: ProductIdParam }) otherId: string,
    @CurrentUser() principal: Principal,
  ): Promise<void> {
    await this.duplicates.dismiss(productId, otherId, principal.userId);
  }

  @Delete('dismissals/:productId/:otherId')
  @HttpCode(204)
  @Roles('admin')
  @ApiOperation({
    summary: 'List a dismissed pair again',
    description: '404 when the pair was not dismissed. Audited.',
  })
  @ApiNoContentResponse({ description: 'Restored.' })
  async restore(
    @Param('productId', { schema: ProductIdParam }) productId: string,
    @Param('otherId', { schema: ProductIdParam }) otherId: string,
  ): Promise<void> {
    await this.duplicates.restore(productId, otherId);
  }
}
