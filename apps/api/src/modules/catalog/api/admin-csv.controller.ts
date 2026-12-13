import { Body, Controller, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiProduces } from '@nestjs/swagger';
import type { Response } from 'express';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { CatalogExport } from '../application/export.js';
import { CatalogImport } from '../application/import.js';
import { type TermKind, termKindOf } from '../domain/term.js';
import {
  CatalogImportRequest,
  CatalogImportResultResponse,
  ProductExportQuery,
  TermExportQuery,
  TermKindParam,
} from './schemas.js';

const CSV = 'text/csv';

const IMPORT_DESCRIPTION = [
  'The file is a CSV the browser uploaded with POST /v1/uploads (kind catalog_import): UTF-8, a header line, one row per entry, the columns an export writes. A row matches an entry by id, else by barcode or code, else by a slug or an exact name it gives, and is created when nothing matches; a cell left empty keeps what the entry has.',
  'Every row runs through the same rules as the editor, in one transaction. Any row with an error rolls the whole run back and 422 catalog.import_invalid lists each error in errors, with a pointer such as /rows/7/name_en (rows as a spreadsheet numbers them, the header being row 1). Mode validate runs the same check and never writes.',
].join(' ');

function kindOf(path: z.infer<typeof TermKindParam>): TermKind {
  const kind = termKindOf(path);
  if (kind === undefined) throw new Error(`No term kind at ${path}`);
  return kind;
}

function languagesOf(value: string | undefined): string[] | undefined {
  return value === undefined ? undefined : value.split(',');
}

/** The catalog's CSV files: the first catalog load, and the translator's round trip (architecture doc, "Admin editing"). */
@Controller('admin/catalog')
@ApiBearerAuth()
export class AdminCsvController {
  constructor(
    private readonly imports: CatalogImport,
    private readonly exports: CatalogExport,
    private readonly context: CurrentContext,
  ) {}

  private language(): string {
    return this.context.get()?.language ?? 'ar';
  }

  private sendCsv(res: Response, name: string, csv: string): string {
    const day = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', `${CSV}; charset=utf-8`);
    res.setHeader('Content-Disposition', `attachment; filename="${name}-${day}.csv"`);
    return csv;
  }

  @Post('imports/products')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Import products from a CSV file',
    description: `${IMPORT_DESCRIPTION} A products file names its category, brand, manufacturer and ingredients by id, slug or exact name, species and pack units by code or name; lists separate items with a semicolon, ingredients as "name: strength". A status column of published publishes the row once it is complete, draft takes it off the storefront.`,
  })
  @ApiOkResponse({
    description: 'What the import did, or would do.',
    standardSchema: CatalogImportResultResponse,
  })
  importProducts(
    @Body({ schema: CatalogImportRequest }) body: z.infer<typeof CatalogImportRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof CatalogImportResultResponse>> {
    return this.imports.importProducts(body.uploadKey, body.mode, principal.userId);
  }

  @Post('imports/terms/:kind')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Import terms of a kind from a CSV file',
    description: `${IMPORT_DESCRIPTION} A terms file has id, then code for species and pack units, parent (a category by id, slug or name) and position for categories, then name_<lang>, description_<lang> (categories) and slug_<lang> (categories and brands).`,
  })
  @ApiOkResponse({
    description: 'What the import did, or would do.',
    standardSchema: CatalogImportResultResponse,
  })
  importTerms(
    @Param('kind', { schema: TermKindParam }) path: z.infer<typeof TermKindParam>,
    @Body({ schema: CatalogImportRequest }) body: z.infer<typeof CatalogImportRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof CatalogImportResultResponse>> {
    return this.imports.importTerms(kindOf(path), body.uploadKey, body.mode, principal.userId);
  }

  @Get('exports/products')
  @Roles('ops')
  @ApiProduces(CSV)
  @ApiOperation({
    summary: 'Export products as a CSV file',
    description:
      'Every live product the filters match, in the columns the import takes, with a UTF-8 byte order mark so Excel reads Arabic. References are written as a person would type them: a slug or name in the response language, a code for species and pack units. Filter by missingLanguage for the file a translator fills in; template gives the header line alone.',
  })
  @ApiOkResponse({ description: 'The file.', content: { [CSV]: { schema: { type: 'string' } } } })
  async exportProducts(
    @Query({ schema: ProductExportQuery }) query: z.infer<typeof ProductExportQuery>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const { languages, template, ...filter } = query;
    const csv = await this.exports.exportProducts(filter, {
      languages: languagesOf(languages),
      language: this.language(),
      template,
    });
    return this.sendCsv(res, 'products', csv);
  }

  @Get('exports/terms/:kind')
  @Roles('ops')
  @ApiProduces(CSV)
  @ApiOperation({
    summary: 'Export the terms of a kind as a CSV file',
    description:
      'Every live term of the kind, in the columns the import takes, with a UTF-8 byte order mark. A category names its parent by slug in the response language.',
  })
  @ApiOkResponse({ description: 'The file.', content: { [CSV]: { schema: { type: 'string' } } } })
  async exportTerms(
    @Param('kind', { schema: TermKindParam }) path: z.infer<typeof TermKindParam>,
    @Query({ schema: TermExportQuery }) query: z.infer<typeof TermExportQuery>,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const csv = await this.exports.exportTerms(kindOf(path), {
      languages: languagesOf(query.languages),
      language: this.language(),
      template: query.template,
    });
    return this.sendCsv(res, path, csv);
  }
}
