import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { DomainError } from '@vet/contracts';
import type { z } from 'zod';
import { Public } from '../../../shared/auth/decorators.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { CatalogProducts } from '../application/products.js';
import { CatalogTerms, type ResolvedTerm } from '../application/terms.js';
import { type ProductBody, type ProductSummaryBody, ProductViews } from './product-views.js';
import {
  BrandDetailsResponse,
  BrandListResponse,
  BrandSlugParam,
  CategoryChildResponse,
  CategoryDetailsResponse,
  CategorySlugParam,
  CategoryTreeResponse,
  ProductListQuery,
  ProductListResponse,
  ProductResponse,
  ProductSlugParam,
  SpeciesListResponse,
} from './schemas.js';

function categoryBody(term: ResolvedTerm): z.infer<typeof CategoryChildResponse> {
  return {
    id: term.id,
    name: term.name,
    language: term.language,
    description: term.description,
    slug: term.slug ?? '',
    position: term.position ?? 0,
  };
}

/** The catalog as buyers see it: one language per request, with the fallback the architecture describes. */
@Controller('catalog')
export class CatalogController {
  constructor(
    private readonly terms: CatalogTerms,
    private readonly products: CatalogProducts,
    private readonly views: ProductViews,
    private readonly context: CurrentContext,
  ) {}

  private language(): string {
    return this.context.get()?.language ?? 'ar';
  }

  @Public()
  @Get('categories')
  @ApiOperation({
    summary: 'The category tree',
    description:
      'Top-level categories with their sub-categories, by position, in the response language. A category without text in that language falls back to the default language and says so in `language`.',
  })
  @ApiOkResponse({ description: 'The tree.', standardSchema: CategoryTreeResponse })
  async categories(): Promise<z.infer<typeof CategoryTreeResponse>> {
    const all = await this.terms.resolve('category', this.language());
    return {
      categories: all
        .filter((term) => term.level === 1)
        .map((parent) => ({
          ...categoryBody(parent),
          children: all.filter((child) => child.parentId === parent.id).map(categoryBody),
        })),
    };
  }

  @Public()
  @Get('categories/:slug')
  @ApiOperation({
    summary: 'One category by its address',
    description:
      'The slug in the response language, current or old: `slug` in the answer is the current address, so a page fetched by an old one redirects there. `slugs` lists the current address of every language the category has text in. A top-level category lists its sub-categories; a sub-category names its parent.',
  })
  @ApiOkResponse({ description: 'The category.', standardSchema: CategoryDetailsResponse })
  async category(
    @Param('slug', { schema: CategorySlugParam }) slug: string,
  ): Promise<z.infer<typeof CategoryDetailsResponse>> {
    const language = this.language();
    const found = await this.terms.findBySlug('category', language, slug);
    if (found === undefined) throw new DomainError('common.not_found');
    const all = await this.terms.resolve('category', language);
    const parent = all.find((term) => term.id === found.term.parentId);
    return {
      ...categoryBody(found.term),
      slugs: found.term.slugs,
      parent:
        parent === undefined ? null : { id: parent.id, name: parent.name, slug: parent.slug ?? '' },
      children: all.filter((term) => term.parentId === found.term.id).map(categoryBody),
    };
  }

  @Public()
  @Get('brands')
  @ApiOperation({ summary: 'The brands', description: 'Sorted by name in the response language.' })
  @ApiOkResponse({ description: 'The brands.', standardSchema: BrandListResponse })
  async brands(): Promise<z.infer<typeof BrandListResponse>> {
    const language = this.language();
    const collator = new Intl.Collator(language);
    const brands = await this.terms.resolve('brand', language);
    return {
      brands: [...brands]
        .sort((a, b) => collator.compare(a.name, b.name))
        .map((term) => ({
          id: term.id,
          name: term.name,
          language: term.language,
          slug: term.slug ?? '',
        })),
    };
  }

  @Public()
  @Get('brands/:slug')
  @ApiOperation({
    summary: 'One brand by its address',
    description:
      'The slug in the response language, current or old: `slug` in the answer is the current address, so a page fetched by an old one redirects there. `slugs` lists the current address of every language the brand has text in.',
  })
  @ApiOkResponse({ description: 'The brand.', standardSchema: BrandDetailsResponse })
  async brand(
    @Param('slug', { schema: BrandSlugParam }) slug: string,
  ): Promise<z.infer<typeof BrandDetailsResponse>> {
    const found = await this.terms.findBySlug('brand', this.language(), slug);
    if (found === undefined) throw new DomainError('common.not_found');
    return {
      id: found.term.id,
      name: found.term.name,
      language: found.term.language,
      slug: found.term.slug ?? '',
      description: found.term.description,
      slugs: found.term.slugs,
    };
  }

  @Public()
  @Get('species')
  @ApiOperation({ summary: 'The species', description: 'For filters and product pages.' })
  @ApiOkResponse({ description: 'The species.', standardSchema: SpeciesListResponse })
  async species(): Promise<z.infer<typeof SpeciesListResponse>> {
    const species = await this.terms.resolve('species', this.language());
    return {
      species: species.map((term) => ({
        id: term.id,
        name: term.name,
        language: term.language,
        code: term.code ?? '',
      })),
    };
  }

  @Public()
  @Get('products')
  @ApiOperation({
    summary: 'Published products',
    description:
      'Newest first, in the response language, with the main image and the names of the category, brand and pack unit. Filter by category (a top-level one includes its sub-categories), brand or species, or ask for particular products by ids; page with nextCursor. Offers, prices and search come with the storefront.',
  })
  @ApiOkResponse({ description: 'A page of products.', standardSchema: ProductListResponse })
  async listProducts(
    @Query({ schema: ProductListQuery }) query: z.infer<typeof ProductListQuery>,
  ): Promise<z.infer<typeof ProductListResponse>> {
    const [page, context] = await Promise.all([
      this.products.listPublished(query),
      this.views.context(this.language()),
    ]);
    const products: ProductSummaryBody[] = [];
    for (const product of page.products) {
      const summary = await this.views.summary(product, context);
      if (summary !== undefined) products.push(summary);
    }
    return { products, nextCursor: page.nextCursor };
  }

  @Public()
  @Get('products/:slug')
  @ApiOperation({
    summary: 'One published product by its address',
    description:
      'The slug in the response language, current or old: `slug` in the answer is the current address, so a page fetched by an old one redirects there. `slugs` lists the current address of every language the product has text in. A product without text in the requested language falls back to the default language and says so in `language`.',
  })
  @ApiOkResponse({ description: 'The product.', standardSchema: ProductResponse })
  async product(@Param('slug', { schema: ProductSlugParam }) slug: string): Promise<ProductBody> {
    const language = this.language();
    const found = await this.products.findPublished(language, slug);
    if (found === undefined) throw new DomainError('common.not_found');
    const body = await this.views.detail(found.product, await this.views.context(language));
    if (body === undefined) throw new DomainError('common.not_found');
    return body;
  }
}
