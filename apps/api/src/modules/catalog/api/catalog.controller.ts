import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { Public } from '../../../shared/auth/decorators.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { CatalogTerms, type ResolvedTerm } from '../application/terms.js';
import {
  BrandListResponse,
  CategoryChildResponse,
  CategoryTreeResponse,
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
}
