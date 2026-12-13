import { DomainError } from '@vet/contracts';
import { pickTranslation } from '@vet/i18n';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import { isValidSlug, slugify } from '../domain/slug.js';
import {
  diffTerms,
  disallowedFields,
  flattenTerm,
  type Term,
  type TermDiff,
  termEventPayload,
  type TermKind,
  type TermRecord,
  TERM_RULES,
  type TermTranslation,
  type TranslationInput,
  translationKey,
} from '../domain/term.js';
import type {
  EventPublisher,
  LanguageDirectory,
  TermsRepository,
  TermListFilter,
} from './ports.js';
import { reserveFreeSlug } from './slugs.js';

export const TERM_EVENT = 'catalog.CatalogTermUpdated';

export interface NewTermInput {
  readonly code?: string | undefined;
  readonly parentId?: string | null | undefined;
  readonly position?: number | undefined;
  readonly translations: Readonly<Record<string, TranslationInput>>;
}

export interface TermChanges {
  readonly parentId?: string | null | undefined;
  readonly position?: number | undefined;
  /** Languages named here are written; the others keep their rows. */
  readonly translations?: Readonly<Record<string, TranslationInput>> | undefined;
}

export interface TermQuery extends TermListFilter {
  /** Only terms with no row in this language: the editor's "missing a language" filter. */
  readonly missingLanguage?: string | undefined;
  /** A piece of a name in any language, or of the code; case ignored. */
  readonly q?: string | undefined;
}

/** A term read for one language, after the fallback. */
export interface ResolvedTerm {
  readonly id: string;
  readonly code: string | null;
  readonly parentId: string | null;
  readonly level: number | null;
  readonly position: number | null;
  readonly name: string;
  readonly description: string | null;
  readonly slug: string | null;
  /** The language of the text: the one asked for, unless it fell back. */
  readonly language: string;
}

/** A term read for one language, with the current address in every language it has text in. */
export interface ResolvedTermDetails extends ResolvedTerm {
  readonly slugs: Readonly<Record<string, string>>;
}

function resolvedTerm(term: Term, translation: TermTranslation): ResolvedTerm {
  return {
    id: term.id,
    code: term.code,
    parentId: term.parentId,
    level: term.level,
    position: term.position,
    name: translation.name,
    description: translation.description,
    slug: translation.slug,
    language: translation.languageCode,
  };
}

/**
 * The catalog's terms (see "Multilingual data" and "Admin editing" in the architecture doc).
 * Staff create and edit them with all languages at once; a save writes the term, its
 * translations and any new slug in one transaction and publishes `catalog.CatalogTermUpdated`
 * (the text in every language, for Search and Analytics) with `catalog.AuditRecorded`.
 * Reads for buyers take one language and fall back by whole row.
 */
export class CatalogTerms {
  constructor(
    private readonly terms: TermsRepository,
    private readonly languages: LanguageDirectory,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  async list(kind: TermKind, query: TermQuery): Promise<readonly Term[]> {
    let terms = await this.terms.list(kind, {
      includeDeleted: query.includeDeleted,
      parentId: query.parentId,
    });
    const missing = query.missingLanguage;
    if (missing !== undefined) {
      terms = terms.filter(
        (term) => !term.translations.some((translation) => translation.languageCode === missing),
      );
    }
    const needle = query.q?.trim().toLowerCase();
    if (needle !== undefined && needle !== '') {
      terms = terms.filter(
        (term) =>
          term.code?.includes(needle) === true ||
          term.translations.some((translation) => translation.name.toLowerCase().includes(needle)),
      );
    }
    return terms;
  }

  /** 404 `common.not_found` for an unknown id; a deleted term is returned, with `deletedAt`. */
  async get(kind: TermKind, id: string): Promise<Term> {
    const term = await this.terms.find(kind, id);
    if (term === undefined) throw new DomainError('common.not_found');
    return term;
  }

  /** Terms of a kind for one language: the public lists and the names other modules show. */
  async resolve(kind: TermKind, language: string): Promise<readonly ResolvedTerm[]> {
    const [terms, order] = await Promise.all([
      this.terms.list(kind, { includeDeleted: false }),
      this.languages.order(language),
    ]);
    const resolved: ResolvedTerm[] = [];
    for (const term of terms) {
      const translation = pickTranslation(term.translations, order);
      if (translation === undefined) continue;
      resolved.push(resolvedTerm(term, translation));
    }
    return resolved;
  }

  /**
   * The live category or brand that has, or once had, `slug` in `language`, and whether that is
   * still its address: the public page redirects to the current one when it is not.
   */
  async findBySlug(
    kind: TermKind,
    language: string,
    slug: string,
  ): Promise<{ readonly term: ResolvedTermDetails; readonly current: boolean } | undefined> {
    const found = await this.terms.findBySlug(kind, language, slug);
    if (found?.term.deletedAt !== null) return undefined;
    const order = await this.languages.order(language);
    const translation = pickTranslation(found.term.translations, order);
    if (translation === undefined) return undefined;
    const slugs: Record<string, string> = {};
    for (const row of found.term.translations) {
      if (row.slug !== null) slugs[row.languageCode] = row.slug;
    }
    return { term: { ...resolvedTerm(found.term, translation), slugs }, current: found.current };
  }

  async create(
    kind: TermKind,
    input: NewTermInput,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<Term> {
    const rules = TERM_RULES[kind];
    this.assertFieldsAllowed(kind, input);
    if (Object.keys(input.translations).length === 0) {
      throw new DomainError('catalog.translation_required');
    }
    const code = input.code?.trim() ?? null;
    if (rules.hasCode && code === null) throw new DomainError('catalog.code_required');
    await this.assertLanguagesKnown(Object.keys(input.translations));
    return this.uow.run(async () => {
      const parentId = rules.hasParent ? await this.checkedParent(input.parentId ?? null) : null;
      const record = await this.terms.insert(
        kind,
        {
          code,
          parentId,
          level: rules.hasParent ? (parentId === null ? 1 : 2) : null,
          position: rules.hasParent ? (input.position ?? 0) : null,
          updatedBy: actorUserId,
        },
        now,
      );
      if (record === undefined) {
        throw new DomainError('catalog.code_taken', { code: code ?? '' });
      }
      await this.writeTranslations(record, [], input.translations);
      const term = await this.get(kind, record.id);
      await this.publish(term, 'created', {
        changedFields: Object.keys(flattenTerm(term)),
        before: {},
        after: flattenTerm(term),
      });
      return term;
    });
  }

  /**
   * Applies `changes` on top of the version the client read (409 `common.version_conflict` when
   * it moved on). A change that alters nothing keeps the version and records nothing.
   */
  async update(
    kind: TermKind,
    id: string,
    changes: TermChanges,
    expectedVersion: number,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<Term> {
    const rules = TERM_RULES[kind];
    this.assertFieldsAllowed(kind, changes);
    await this.assertLanguagesKnown(Object.keys(changes.translations ?? {}));
    return this.uow.run(async () => {
      const current = await this.get(kind, id);
      if (current.version !== expectedVersion) throw new DomainError('common.version_conflict');
      if (current.deletedAt !== null) throw new DomainError('catalog.term_deleted');

      let parentId = current.parentId;
      if (
        rules.hasParent &&
        changes.parentId !== undefined &&
        changes.parentId !== current.parentId
      ) {
        if (changes.parentId === id) throw new DomainError('catalog.invalid_parent');
        if (changes.parentId !== null && (await this.terms.hasActiveChildren(id))) {
          throw new DomainError('catalog.has_children');
        }
        parentId = await this.checkedParent(changes.parentId);
      }
      await this.writeTranslations(current, current.translations, changes.translations ?? {});
      const written = await this.get(kind, id);
      const diff = diffTerms(current, written);
      const positionChanged =
        rules.hasParent && changes.position !== undefined && changes.position !== current.position;
      if (diff.changedFields.length === 0 && parentId === current.parentId && !positionChanged) {
        return current;
      }
      const updated = await this.terms.update(
        kind,
        id,
        {
          parentId,
          level: rules.hasParent ? (parentId === null ? 1 : 2) : null,
          ...(positionChanged ? { position: changes.position } : {}),
        },
        expectedVersion,
        actorUserId,
        now,
      );
      if (updated === undefined) throw new DomainError('common.version_conflict');
      const term = await this.get(kind, id);
      await this.publish(term, 'updated', diffTerms(current, term));
      return term;
    });
  }

  /**
   * Categories and brands are marked deleted and keep their rows, slugs included; the other kinds
   * are removed outright. Either way nothing may still point at the term (409 `catalog.term_in_use`).
   */
  async remove(
    kind: TermKind,
    id: string,
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<Term> {
    const rules = TERM_RULES[kind];
    return this.uow.run(async () => {
      const current = await this.get(kind, id);
      if (current.deletedAt !== null) throw new DomainError('catalog.term_deleted');
      if (await this.terms.isInUse(current)) throw new DomainError('catalog.term_in_use');
      const diff: TermDiff = {
        changedFields: ['deletedAt'],
        before: { deletedAt: null },
        after: { deletedAt: now.toISOString() },
      };
      if (rules.softDelete) {
        const deleted = await this.terms.softDelete(kind, id, current.version, actorUserId, now);
        if (deleted === undefined) throw new DomainError('common.version_conflict');
        const term = await this.get(kind, id);
        await this.publish(term, 'deleted', diff);
        return term;
      }
      await this.terms.delete(current);
      const gone: Term = {
        ...current,
        version: current.version + 1,
        updatedAt: now,
        updatedBy: actorUserId,
        deletedAt: now,
      };
      await this.publish(gone, 'deleted', diff);
      return gone;
    });
  }

  private assertFieldsAllowed(kind: TermKind, input: NewTermInput | TermChanges): void {
    const [field] = disallowedFields(kind, input);
    if (field !== undefined) throw new DomainError('catalog.field_not_allowed', { field });
  }

  private async assertLanguagesKnown(codes: readonly string[]): Promise<void> {
    if (codes.length === 0) return;
    const { active } = await this.languages.snapshot();
    const unknown = codes.find((code) => !active.includes(code));
    if (unknown !== undefined)
      throw new DomainError('catalog.unknown_language', { language: unknown });
  }

  /** A parent must be a live top-level category. */
  private async checkedParent(parentId: string | null): Promise<string | null> {
    if (parentId === null) return null;
    const parent = await this.terms.find('category', parentId);
    if (parent?.deletedAt !== null || parent.level !== 1) {
      throw new DomainError('catalog.invalid_parent');
    }
    return parentId;
  }

  /** Writes the languages in `inputs`: a new row gets a slug from its name unless one is given; an existing row keeps its slug unless one is given. */
  private async writeTranslations(
    term: TermRecord,
    existing: readonly TermTranslation[],
    inputs: Readonly<Record<string, TranslationInput>>,
  ): Promise<void> {
    const rules = TERM_RULES[term.kind];
    for (const [languageCode, input] of Object.entries(inputs)) {
      const current = existing.find((translation) => translation.languageCode === languageCode);
      const name = input.name.trim();
      if (
        rules.uniqueName &&
        (await this.terms.isNameTaken(term.kind, languageCode, name, translationKey(term)))
      ) {
        throw new DomainError('catalog.name_taken', { language: languageCode, name });
      }
      const description =
        input.description === undefined
          ? (current?.description ?? null)
          : (input.description?.trim() ?? null);
      let slug: string | null = current?.slug ?? null;
      if (rules.hasSlug) {
        if (input.slug !== undefined) {
          if (!isValidSlug(input.slug))
            throw new DomainError('catalog.slug_taken', {
              language: languageCode,
              slug: input.slug,
            });
          if (input.slug !== current?.slug)
            slug = await this.reserveSlug(term, languageCode, input.slug, false);
        } else if (current === undefined) {
          slug = await this.reserveSlug(term, languageCode, slugify(name), true);
        }
      }
      await this.terms.upsertTranslation(term, {
        languageCode,
        name,
        description: description === '' ? null : description,
        slug,
      });
    }
  }

  /** The slug, or with `-2`, `-3` when made from the name and taken; 409 for a given slug that is taken. */
  private reserveSlug(
    term: TermRecord,
    languageCode: string,
    wanted: string,
    fromName: boolean,
  ): Promise<string> {
    return reserveFreeSlug(wanted, languageCode, fromName, term.id.slice(-12), (slug) =>
      this.terms.reserveSlug(term, languageCode, slug),
    );
  }

  private async publish(
    term: Term,
    action: 'created' | 'updated' | 'deleted',
    diff: TermDiff,
  ): Promise<void> {
    const { aggregateType } = TERM_RULES[term.kind];
    await this.events.publish({
      type: TERM_EVENT,
      aggregateType,
      aggregateId: term.id,
      sequenceNumber: term.version,
      payload: termEventPayload(term, action === 'deleted'),
    });
    await this.events.publish(
      auditEvent({
        module: 'catalog',
        aggregateId: term.id,
        sequenceNumber: term.version,
        record: {
          action: `${aggregateType}.${action}`,
          entityType: `catalog.${aggregateType}`,
          entityId: term.id,
          changedFields: diff.changedFields,
          before: diff.before,
          after: diff.after,
        },
      }),
    );
  }
}
