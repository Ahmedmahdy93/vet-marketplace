import { DomainError } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import { uuidv7 } from '../../../shared/ids/uuidv7.js';
import type { QueryLexicon } from '../domain/query.js';
import type {
  EventPublisher,
  LanguageList,
  LexiconRepository,
  LexiconWord,
  SynonymGroup,
} from './ports.js';

/** How long a process keeps the lists before reading them again. */
export const LEXICON_CACHE_MS = 60_000;
/** The most words one list or group may hold. */
export const MAX_LEXICON_WORDS = 500;

interface LanguageLexicon {
  readonly stopWords: ReadonlySet<string>;
  readonly synonyms: ReadonlyMap<string, readonly string[]>;
  readonly loadedAt: number;
}

const QUERY_LANGUAGES = ['ar', 'en'] as const;

/**
 * The stop words and synonyms (architecture doc, "Search per language": tables, as RDS cannot
 * load dictionary files). Queries read them through a short cache; staff change them under
 * /v1/admin/search, and every change is audited.
 */
export class SearchLexicon {
  private readonly cache = new Map<string, LanguageLexicon>();

  constructor(
    private readonly repository: LexiconRepository,
    private readonly languages: LanguageList,
    private readonly events: EventPublisher,
    private readonly uow: UnitOfWork,
    private readonly now: () => number = Date.now,
  ) {}

  /** The lists a query is built with, for Arabic and English words. */
  async forQuery(): Promise<QueryLexicon> {
    const loaded = new Map<string, LanguageLexicon>();
    for (const language of QUERY_LANGUAGES) {
      loaded.set(language, await this.load(language));
    }
    const of = (language: string): LanguageLexicon | undefined => loaded.get(language);
    return {
      isStopWord: (language, stem) => of(language)?.stopWords.has(stem) ?? false,
      synonymsOf: (language, stem) => of(language)?.synonyms.get(stem),
    };
  }

  async stopWords(language: string): Promise<readonly LexiconWord[]> {
    await this.requireLanguage(language);
    return this.repository.stopWords(language);
  }

  async replaceStopWords(
    language: string,
    words: readonly string[],
    actorUserId: string,
  ): Promise<readonly LexiconWord[]> {
    await this.requireLanguage(language);
    const cleaned = cleanWords(words);
    const after = await this.uow.run(async () => {
      const before = await this.repository.stopWords(language);
      const replaced = await this.repository.replaceStopWords(language, cleaned, actorUserId);
      await this.events.publish(
        auditEvent({
          module: 'search',
          aggregateId: uuidv7(),
          sequenceNumber: 1,
          record: {
            action: 'stop_words.replaced',
            entityType: 'search.stop_words',
            entityId: language,
            changedFields: ['words'],
            before: { words: before.map((word) => word.word) },
            after: { words: replaced.map((word) => word.word) },
          },
        }),
      );
      return replaced;
    });
    this.cache.delete(language);
    return after;
  }

  async synonymGroups(language: string): Promise<readonly SynonymGroup[]> {
    await this.requireLanguage(language);
    return this.repository.synonymGroups(language);
  }

  async createSynonymGroup(
    language: string,
    words: readonly string[],
    actorUserId: string,
  ): Promise<SynonymGroup> {
    await this.requireLanguage(language);
    const cleaned = cleanWords(words);
    const stems = await this.repository.stemsOf(cleaned);
    const empty = stems.findIndex((stem) => stem === '');
    if (empty !== -1) {
      throw new DomainError('search.invalid_word', { word: cleaned[empty] ?? '' });
    }
    if (new Set(stems).size < 2) throw new DomainError('search.synonyms_need_two_words');
    const group = await this.uow.run(async () => {
      const created = await this.repository.createSynonymGroup(language, cleaned, actorUserId);
      await this.events.publish(
        auditEvent({
          module: 'search',
          aggregateId: created.id,
          sequenceNumber: 1,
          record: {
            action: 'synonyms.created',
            entityType: 'search.synonym_group',
            entityId: created.id,
            changedFields: ['language', 'words'],
            before: {},
            after: { language, words: created.words.map((word) => word.word) },
          },
        }),
      );
      return created;
    });
    this.cache.delete(language);
    return group;
  }

  /** 404 `common.not_found` for an unknown group. */
  async deleteSynonymGroup(id: string): Promise<void> {
    const group = await this.uow.run(async () => {
      const found = await this.repository.findSynonymGroup(id);
      if (found === undefined) throw new DomainError('common.not_found');
      await this.repository.deleteSynonymGroup(id);
      await this.events.publish(
        auditEvent({
          module: 'search',
          aggregateId: found.id,
          sequenceNumber: 2,
          record: {
            action: 'synonyms.deleted',
            entityType: 'search.synonym_group',
            entityId: found.id,
            changedFields: ['language', 'words'],
            before: { language: found.languageCode, words: found.words.map((word) => word.word) },
            after: {},
          },
        }),
      );
      return found;
    });
    this.cache.delete(group.languageCode);
  }

  private async load(language: string): Promise<LanguageLexicon> {
    const cached = this.cache.get(language);
    if (cached !== undefined && this.now() - cached.loadedAt < LEXICON_CACHE_MS) return cached;
    const [stopWords, groups] = await Promise.all([
      this.repository.stopWords(language),
      this.repository.synonymGroups(language),
    ]);
    const synonyms = new Map<string, readonly string[]>();
    for (const group of groups) {
      const stems = [...new Set(group.words.map((word) => word.stem))];
      for (const stem of stems) synonyms.set(stem, stems);
    }
    const loaded: LanguageLexicon = {
      stopWords: new Set(stopWords.map((word) => word.stem)),
      synonyms,
      loadedAt: this.now(),
    };
    this.cache.set(language, loaded);
    return loaded;
  }

  private async requireLanguage(language: string): Promise<void> {
    const snapshot = await this.languages.snapshot();
    if (!snapshot.active.includes(language)) {
      throw new DomainError('search.unknown_language', { language });
    }
  }
}

/** Trimmed, non-empty, unique (case ignored), at most MAX_LEXICON_WORDS. */
export function cleanWords(words: readonly string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of words) {
    const word = raw.trim().replaceAll(/\s+/gu, ' ');
    const key = word.toLowerCase();
    if (word === '' || seen.has(key)) continue;
    seen.add(key);
    cleaned.push(word);
  }
  if (cleaned.length > MAX_LEXICON_WORDS) {
    throw new DomainError('search.too_many_words', { max: MAX_LEXICON_WORDS });
  }
  return cleaned;
}
