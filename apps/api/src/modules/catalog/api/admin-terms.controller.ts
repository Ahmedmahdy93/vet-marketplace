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
import { LaunchTerms } from '../application/launch-terms.js';
import { LANGUAGE_DIRECTORY, type LanguageDirectory } from '../application/ports.js';
import { CatalogTerms } from '../application/terms.js';
import {
  missingLanguages,
  type Term,
  type TermKind,
  TERM_RULES,
  termKindOf,
} from '../domain/term.js';
import {
  CreateTermRequest,
  LaunchTermsResponse,
  TermIdParam,
  TermKindParam,
  TermListQuery,
  TermListResponse,
  TermResponse,
  UpdateTermRequest,
} from './schemas.js';

export function termBody(term: Term, required: readonly string[]): z.infer<typeof TermResponse> {
  const translations: z.infer<typeof TermResponse>['translations'] = {};
  for (const translation of term.translations) {
    translations[translation.languageCode] = {
      name: translation.name,
      description: translation.description,
      slug: translation.slug,
    };
  }
  return {
    kind: TERM_RULES[term.kind].path,
    id: term.id,
    code: term.code,
    parentId: term.parentId,
    level: term.level,
    position: term.position,
    version: term.version,
    translations,
    missingLanguages: missingLanguages(term, required),
    deletedAt: term.deletedAt?.toISOString() ?? null,
    createdAt: term.createdAt.toISOString(),
    updatedAt: term.updatedAt.toISOString(),
    updatedBy: term.updatedBy,
  };
}

function kindOf(path: z.infer<typeof TermKindParam>): TermKind {
  const kind = termKindOf(path);
  if (kind === undefined) throw new Error(`No term kind at ${path}`);
  return kind;
}

/**
 * The catalog editor's terms: one set of routes for every kind, with the text in every language
 * side by side, so one admin screen edits them all (architecture doc, "Admin editing").
 */
@Controller('admin/catalog')
@ApiBearerAuth()
export class AdminTermsController {
  constructor(
    private readonly terms: CatalogTerms,
    private readonly launch: LaunchTerms,
    @Inject(LANGUAGE_DIRECTORY) private readonly languages: LanguageDirectory,
  ) {}

  @Get('terms/:kind')
  @Roles('ops')
  @ApiOperation({
    summary: 'List the terms of a kind',
    description:
      'Every term with its text in every language and the languages it still lacks, for the translation editor and its "missing a language" filter. Categories come by position, then creation.',
  })
  @ApiOkResponse({ description: 'The terms.', standardSchema: TermListResponse })
  async list(
    @Param('kind', { schema: TermKindParam }) path: z.infer<typeof TermKindParam>,
    @Query({ schema: TermListQuery }) query: z.infer<typeof TermListQuery>,
  ): Promise<z.infer<typeof TermListResponse>> {
    const { required } = await this.languages.snapshot();
    const terms = await this.terms.list(kindOf(path), {
      includeDeleted: query.includeDeleted ?? false,
      parentId: query.topLevel === true ? null : query.parentId,
      missingLanguage: query.missingLanguage,
      q: query.q,
    });
    return { terms: terms.map((term) => termBody(term, required)) };
  }

  @Post('terms/:kind')
  @HttpCode(201)
  @Roles('admin')
  @ApiOperation({
    summary: 'Create a term',
    description:
      'With its text in one or more languages (422 catalog.translation_required without any). A category or brand gets an address per language from its name unless one is given; an address another term has or once had answers 409 catalog.slug_taken. Species and pack units need a code (409 catalog.code_taken when used). Publishes catalog.CatalogTermUpdated and an audit entry.',
  })
  @ApiCreatedResponse({ description: 'The term.', standardSchema: TermResponse })
  async create(
    @Param('kind', { schema: TermKindParam }) path: z.infer<typeof TermKindParam>,
    @Body({ schema: CreateTermRequest }) body: z.infer<typeof CreateTermRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof TermResponse>> {
    const { required } = await this.languages.snapshot();
    return termBody(await this.terms.create(kindOf(path), body, principal.userId), required);
  }

  @Get('terms/:kind/:id')
  @Roles('ops')
  @ApiOperation({
    summary: 'One term',
    description: 'A deleted category or brand is returned with deletedAt set.',
  })
  @ApiOkResponse({ description: 'The term.', standardSchema: TermResponse })
  async get(
    @Param('kind', { schema: TermKindParam }) path: z.infer<typeof TermKindParam>,
    @Param('id', { schema: TermIdParam }) id: string,
  ): Promise<z.infer<typeof TermResponse>> {
    const { required } = await this.languages.snapshot();
    return termBody(await this.terms.get(kindOf(path), id), required);
  }

  @Put('terms/:kind/:id')
  @Roles('admin')
  @ApiOperation({
    summary: 'Change a term',
    description:
      'Send the version you read; 409 common.version_conflict when it changed since. Languages in translations are written, the rest keep their text; a translation keeps its address unless a new one is sent, so links stay valid, and every address ever used keeps redirecting. A change that alters nothing is a no-op.',
  })
  @ApiOkResponse({ description: 'The term as it is now.', standardSchema: TermResponse })
  async update(
    @Param('kind', { schema: TermKindParam }) path: z.infer<typeof TermKindParam>,
    @Param('id', { schema: TermIdParam }) id: string,
    @Body({ schema: UpdateTermRequest }) body: z.infer<typeof UpdateTermRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof TermResponse>> {
    const { required } = await this.languages.snapshot();
    const { version, ...changes } = body;
    return termBody(
      await this.terms.update(kindOf(path), id, changes, version, principal.userId),
      required,
    );
  }

  @Delete('terms/:kind/:id')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Delete a term',
    description:
      'Categories and brands are marked deleted and keep their addresses; the other kinds are removed. 409 catalog.term_in_use while products or sub-categories point at it.',
  })
  @ApiOkResponse({
    description: 'The term as it was, with deletedAt.',
    standardSchema: TermResponse,
  })
  async remove(
    @Param('kind', { schema: TermKindParam }) path: z.infer<typeof TermKindParam>,
    @Param('id', { schema: TermIdParam }) id: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof TermResponse>> {
    const { required } = await this.languages.snapshot();
    return termBody(await this.terms.remove(kindOf(path), id, principal.userId), required);
  }

  @Post('launch-terms')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Load the launch terms',
    description:
      "The spec's nine launch categories, the species and the pack units, in Arabic and English, created like any other term. Safe to call again: what exists is left as staff have it.",
  })
  @ApiOkResponse({ description: 'How many were created.', standardSchema: LaunchTermsResponse })
  async loadLaunchTerms(
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof LaunchTermsResponse>> {
    return this.launch.load(principal.userId);
  }
}
