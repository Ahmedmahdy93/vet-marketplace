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
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { SearchLexicon } from '../application/lexicon.js';
import { REBUILD_QUEUE, type RebuildQueue } from '../application/ports.js';
import { synonymGroupBody } from './bodies.js';
import {
  CreateSynonymGroupRequest,
  GroupIdParam,
  LanguageParam,
  RebuildQueuedResponse,
  ReplaceStopWordsRequest,
  StopWordsResponse,
  SynonymGroupListQuery,
  SynonymGroupListResponse,
  SynonymGroupResponse,
} from './schemas.js';

/** Staff tuning of the search: the stop words and synonyms per language, and a rebuild of the index. */
@Controller('admin/search')
@Roles('ops')
@ApiBearerAuth()
export class AdminSearchController {
  constructor(
    private readonly lexicon: SearchLexicon,
    @Inject(REBUILD_QUEUE) private readonly rebuild: RebuildQueue,
  ) {}

  @Get('stop-words/:language')
  @ApiOperation({
    summary: 'The stop words of a language',
    description: 'Words a query ignores, such as "for" or "و", with the stem each becomes.',
  })
  @ApiOkResponse({ description: 'The list.', standardSchema: StopWordsResponse })
  async stopWords(
    @Param('language', { schema: LanguageParam }) language: string,
  ): Promise<z.infer<typeof StopWordsResponse>> {
    const words = await this.lexicon.stopWords(language);
    return { language, words: words.map((word) => ({ ...word })) };
  }

  @Put('stop-words/:language')
  @Roles('admin')
  @ApiOperation({
    summary: 'Replace the stop words of a language',
    description:
      'The whole list at once; queries use the new list within a minute. An unknown language answers 422 search.unknown_language. Audited.',
  })
  @ApiOkResponse({ description: 'The list as stored.', standardSchema: StopWordsResponse })
  async replaceStopWords(
    @Param('language', { schema: LanguageParam }) language: string,
    @Body({ schema: ReplaceStopWordsRequest }) body: z.infer<typeof ReplaceStopWordsRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof StopWordsResponse>> {
    const words = await this.lexicon.replaceStopWords(language, body.words, principal.userId);
    return { language, words: words.map((word) => ({ ...word })) };
  }

  @Get('synonyms')
  @ApiOperation({
    summary: 'The synonym groups of a language',
    description: 'Oldest first. A query with a word of a group also matches the other words.',
  })
  @ApiOkResponse({ description: 'The groups.', standardSchema: SynonymGroupListResponse })
  async synonyms(
    @Query({ schema: SynonymGroupListQuery }) query: z.infer<typeof SynonymGroupListQuery>,
  ): Promise<z.infer<typeof SynonymGroupListResponse>> {
    const groups = await this.lexicon.synonymGroups(query.language);
    return { groups: groups.map(synonymGroupBody) };
  }

  @Post('synonyms')
  @Roles('admin')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Add a synonym group',
    description:
      'Two or more words of one language. A word already in another group answers 409 search.synonym_conflict; a word with nothing to index (punctuation only, or a stop-word-like particle) answers 422 search.invalid_word. Audited.',
  })
  @ApiCreatedResponse({ description: 'The group.', standardSchema: SynonymGroupResponse })
  async createSynonyms(
    @Body({ schema: CreateSynonymGroupRequest }) body: z.infer<typeof CreateSynonymGroupRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SynonymGroupResponse>> {
    const group = await this.lexicon.createSynonymGroup(
      body.language,
      body.words,
      principal.userId,
    );
    return synonymGroupBody(group);
  }

  @Delete('synonyms/:groupId')
  @Roles('admin')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a synonym group', description: 'Audited.' })
  @ApiNoContentResponse({ description: 'Removed.' })
  async deleteSynonyms(@Param('groupId', { schema: GroupIdParam }) groupId: string): Promise<void> {
    await this.lexicon.deleteSynonymGroup(groupId);
  }

  @Post('rebuild')
  @Roles('admin')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Rebuild the search index',
    description:
      'Reads every term, product and offer again through their modules and rewrites the documents, in the background. For after a change to the normaliser or a lost event; a request while one is queued joins it.',
  })
  @ApiAcceptedResponse({ description: 'Queued.', standardSchema: RebuildQueuedResponse })
  async rebuildIndex(): Promise<z.infer<typeof RebuildQueuedResponse>> {
    await this.rebuild.enqueue();
    return { queued: true };
  }
}
