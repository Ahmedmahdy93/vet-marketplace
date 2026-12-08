/**
 * A language of the platform (see "Multilingual data" in the architecture doc): a row of
 * `platform.languages`, never a column. Arabic is the default; every language marked
 * `requiredForPublish` needs a translation before a product goes live.
 */
export interface PlatformLanguage {
  /** The two-letter code, such as `ar`. */
  readonly code: string;
  readonly nativeName: string;
  readonly direction: 'rtl' | 'ltr';
  readonly isDefault: boolean;
  readonly requiredForPublish: boolean;
  /** An inactive language is kept for its rows but shown to nobody. */
  readonly status: 'active' | 'inactive';
  readonly sortOrder: number;
}

/** What the modules that hold translations ask for in one go. */
export interface LanguageSnapshot {
  readonly defaultCode: string;
  /** Active languages in display order. */
  readonly active: readonly string[];
  /** The active languages a product must be translated into before publishing. */
  readonly required: readonly string[];
}

export function languageSnapshot(languages: readonly PlatformLanguage[]): LanguageSnapshot {
  const active = [...languages]
    .filter((language) => language.status === 'active')
    .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code));
  const defaultCode = active.find((language) => language.isDefault)?.code ?? active[0]?.code;
  if (defaultCode === undefined) throw new Error('platform.languages has no active language');
  return {
    defaultCode,
    active: active.map((language) => language.code),
    required: active
      .filter((language) => language.requiredForPublish)
      .map((language) => language.code),
  };
}
