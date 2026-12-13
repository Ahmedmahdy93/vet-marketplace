import type { LanguageSnapshot } from '../../platform/index.js';
import type { Term, TermKind, TermRecord, TermTranslation } from '../domain/term.js';

/** Platform's languages, behind a port. */
export interface LanguageDirectory {
  snapshot(): Promise<LanguageSnapshot>;
  /** The languages to try, in order, when reading a translated row for `requested`. */
  order(requested: string): Promise<readonly string[]>;
}
export const LANGUAGE_DIRECTORY = Symbol('LanguageDirectory');

/** The module's outbox, behind a port. */
export interface EventPublisher {
  publish(input: {
    readonly type: string;
    readonly aggregateType: string;
    readonly aggregateId: string;
    readonly sequenceNumber: number;
    readonly payload: Record<string, unknown>;
  }): Promise<string>;
}
export const EVENT_PUBLISHER = Symbol('EventPublisher');

export interface NewTermRecord {
  readonly code: string | null;
  readonly parentId: string | null;
  readonly level: number | null;
  readonly position: number | null;
  readonly updatedBy: string;
}

export interface TermRecordChanges {
  readonly parentId?: string | null | undefined;
  readonly level?: number | null | undefined;
  readonly position?: number | undefined;
}

export interface TermListFilter {
  readonly includeDeleted: boolean;
  /** Categories: `null` for the top level, an id for one parent's children; left out for all. */
  readonly parentId?: string | null | undefined;
}

export interface TermsRepository {
  /** Deleted terms too: admin screens show them. */
  find(kind: TermKind, id: string): Promise<Term | undefined>;
  findByCode(kind: TermKind, code: string): Promise<Term | undefined>;
  /** Ordered by position, then creation, with every translation. */
  list(kind: TermKind, filter: TermListFilter): Promise<readonly Term[]>;
  /** Undefined when the kind's code is already taken. */
  insert(kind: TermKind, record: NewTermRecord, now: Date): Promise<TermRecord | undefined>;
  /** Applies `changes` and bumps the version when it still is `expectedVersion`; undefined when it moved on. */
  update(
    kind: TermKind,
    id: string,
    changes: TermRecordChanges,
    expectedVersion: number,
    updatedBy: string,
    now: Date,
  ): Promise<TermRecord | undefined>;
  softDelete(
    kind: TermKind,
    id: string,
    expectedVersion: number,
    updatedBy: string,
    now: Date,
  ): Promise<TermRecord | undefined>;
  /** The row and its translations; the kind has no slug history. */
  delete(term: TermRecord): Promise<void>;
  /** True when the slug now belongs to the term, new or already its own; false when another term has it. */
  reserveSlug(term: TermRecord, languageCode: string, slug: string): Promise<boolean>;
  upsertTranslation(term: TermRecord, translation: TermTranslation): Promise<void>;
  /** Another term of the kind has this name in the language, case ignored. */
  isNameTaken(
    kind: TermKind,
    languageCode: string,
    name: string,
    exceptKey: string,
  ): Promise<boolean>;
  hasActiveChildren(categoryId: string): Promise<boolean>;
  /** Products or other rows still point at the term. */
  isInUse(term: TermRecord): Promise<boolean>;
}
export const TERMS_REPOSITORY = Symbol('TermsRepository');
