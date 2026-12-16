import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { Public } from '../../../shared/auth/decorators.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { ProductSearch } from '../application/product-search.js';
import { searchBody } from './bodies.js';
import { SearchQuery, SearchResponse } from './schemas.js';

/**
 * Search and browsing for buyers. Answers depend on the governorate and on stock, so the edge
 * never caches them.
 */
@Controller('search')
export class SearchController {
  constructor(
    private readonly search: ProductSearch,
    private readonly context: CurrentContext,
  ) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Search and browse products',
    description:
      'Published products that match the words, in Arabic or English, with spelling variants, stop words and synonyms handled, or a whole barcode; narrowed by category (with its sub-categories), brand, manufacturer, species, availability and price. Each product carries the number of offers that pass for the governorate, the lowest price among them and whether any has stock, plus the counts behind the filters. Text comes in the response language with the usual fallback. An unknown governorate answers 422 search.unknown_region.',
  })
  @ApiOkResponse({
    description: 'One page of products with facets.',
    standardSchema: SearchResponse,
  })
  async find(
    @Query({ schema: SearchQuery }) query: z.infer<typeof SearchQuery>,
  ): Promise<z.infer<typeof SearchResponse>> {
    const results = await this.search.search({
      ...query,
      language: this.context.get()?.language ?? 'ar',
    });
    return searchBody(results);
  }
}
