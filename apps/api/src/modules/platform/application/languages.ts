import { fallbackOrder } from '@vet/i18n';
import {
  type LanguageSnapshot,
  languageSnapshot,
  type PlatformLanguage,
} from '../domain/language.js';
import type { LanguagesRepository } from './ports.js';

/**
 * The platform's languages, a public interface of the module (see "Multilingual data" in the
 * architecture doc). A module that holds translations binds a port of its own to this class:
 * `snapshot()` says which languages exist and which a publish needs, `order()` says how a read
 * falls back. Rows come from a changeset; staff will edit them later.
 */
export class Languages {
  constructor(private readonly languages: LanguagesRepository) {}

  /** Active languages in display order, for clients. */
  async active(): Promise<readonly PlatformLanguage[]> {
    return [...(await this.languages.all())]
      .filter((language) => language.status === 'active')
      .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
  }

  async snapshot(): Promise<LanguageSnapshot> {
    return languageSnapshot(await this.languages.all());
  }

  /** The languages to try when reading a translated row for `requested`: it, the default, the rest. */
  async order(requested: string): Promise<readonly string[]> {
    const snapshot = await this.snapshot();
    return fallbackOrder(requested, snapshot.defaultCode, snapshot.active);
  }
}
