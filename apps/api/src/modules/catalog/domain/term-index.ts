import { pickTranslation } from '@vet/i18n';
import { UUID_PATTERN } from './csv.js';
import { type Term, TERM_RULES } from './term.js';

/** Names compare without case, diacritics-insensitive is for search, not for this. */
function nameKey(name: string): string {
  return name.normalize('NFC').trim().toLowerCase().replace(/\s+/gu, ' ');
}

/** One of several terms matched a reference that should name one. */
export const AMBIGUOUS = Symbol('ambiguous');

/**
 * The live terms of one kind, looked up the ways a CSV cell names one: by id, by code (species
 * and pack units), by the current slug in any language (categories and brands) or by the exact
 * name in any language. The export writes the code, the slug or the name back, so a file round
 * trips, and a person can type what they see in the editor.
 */
export class TermIndex {
  private readonly byId = new Map<string, Term>();
  private readonly byCode = new Map<string, Term>();
  private readonly bySlug = new Map<string, Term[]>();
  private readonly byName = new Map<string, Term[]>();

  static of(terms: readonly Term[]): TermIndex {
    const index = new TermIndex();
    for (const term of terms) index.add(term);
    return index;
  }

  /** Adds or replaces a term; a deleted one is left out. */
  add(term: Term): void {
    const previous = this.byId.get(term.id);
    if (previous !== undefined) this.forget(previous);
    if (term.deletedAt !== null) return;
    this.byId.set(term.id, term);
    if (term.code !== null) this.byCode.set(term.code, term);
    for (const translation of term.translations) {
      if (translation.slug !== null) push(this.bySlug, translation.slug, term);
      push(this.byName, nameKey(translation.name), term);
    }
  }

  private forget(term: Term): void {
    this.byId.delete(term.id);
    if (term.code !== null) this.byCode.delete(term.code);
    for (const list of [...this.bySlug.values(), ...this.byName.values()]) {
      const at = list.findIndex((candidate) => candidate.id === term.id);
      if (at >= 0) list.splice(at, 1);
    }
  }

  get(id: string): Term | undefined {
    return this.byId.get(id);
  }

  /** The species or pack unit with this code. */
  coded(code: string): Term | undefined {
    return this.byCode.get(code);
  }

  /**
   * The one term `reference` names: an id, a code, a current slug in any language, or a name in
   * any language. `AMBIGUOUS` when several terms share the slug or name; undefined when none matches.
   */
  resolve(reference: string): Term | typeof AMBIGUOUS | undefined {
    const value = reference.trim();
    if (value === '') return undefined;
    if (UUID_PATTERN.test(value)) return this.byId.get(value.toLowerCase());
    const byCode = this.byCode.get(value.toLowerCase());
    if (byCode !== undefined) return byCode;
    const bySlug = one(this.bySlug.get(value.normalize('NFC').toLowerCase()));
    if (bySlug !== undefined) return bySlug;
    return one(this.byName.get(nameKey(value)));
  }

  /** The terms that have exactly this name in this language. */
  named(language: string, name: string): Term[] {
    return (this.byName.get(nameKey(name)) ?? []).filter((term) =>
      term.translations.some(
        (translation) =>
          translation.languageCode === language && nameKey(translation.name) === nameKey(name),
      ),
    );
  }

  /** The term that has this slug in any language, if exactly one has. */
  bySlugInAnyLanguage(slug: string): Term | typeof AMBIGUOUS | undefined {
    return one(this.bySlug.get(slug));
  }

  /**
   * How the export names a term: its code, else its slug in the first language of `order` that has
   * one, else its name the same way. The id when it has no text at all.
   */
  static label(term: Term, order: readonly string[]): string {
    if (TERM_RULES[term.kind].hasCode && term.code !== null) return term.code;
    const translation = pickTranslation(term.translations, order);
    if (translation === undefined) return term.id;
    return translation.slug ?? translation.name;
  }
}

function push(map: Map<string, Term[]>, key: string, term: Term): void {
  const list = map.get(key);
  if (list === undefined) {
    map.set(key, [term]);
  } else if (!list.some((candidate) => candidate.id === term.id)) {
    list.push(term);
  }
}

function one(terms: readonly Term[] | undefined): Term | typeof AMBIGUOUS | undefined {
  if (terms === undefined || terms.length === 0) return undefined;
  return terms.length === 1 ? terms[0] : AMBIGUOUS;
}
