import { slugify } from '../domain/slug.js';
import { LAUNCH_TERMS, type LaunchTerm } from '../domain/launch-terms.js';
import type { TermKind } from '../domain/term.js';
import type { TermsRepository } from './ports.js';
import type { CatalogTerms } from './terms.js';

export interface LaunchTermsResult {
  readonly created: number;
  readonly existing: number;
}

/**
 * Loads the launch terms (see `domain/launch-terms.ts`) through the normal use case, once: a
 * term that exists already, by code or by its English slug, is left as staff have it.
 */
export class LaunchTerms {
  constructor(
    private readonly terms: CatalogTerms,
    private readonly repository: TermsRepository,
  ) {}

  async load(actorUserId: string): Promise<LaunchTermsResult> {
    let created = 0;
    let existing = 0;
    for (const launch of LAUNCH_TERMS) {
      if (await this.exists(launch)) {
        existing += 1;
        continue;
      }
      await this.terms.create(
        launch.kind,
        {
          ...(launch.kind === 'species' || launch.kind === 'pack_unit' ? { code: launch.key } : {}),
          ...(launch.position === undefined ? {} : { position: launch.position }),
          translations: launch.translations,
        },
        actorUserId,
      );
      created += 1;
    }
    return { created, existing };
  }

  private async exists(launch: LaunchTerm): Promise<boolean> {
    if (launch.kind === 'species' || launch.kind === 'pack_unit') {
      return (await this.repository.findByCode(launch.kind, launch.key)) !== undefined;
    }
    return this.hasSlug(
      launch.kind,
      launch.translations.en?.slug ?? slugify(launch.translations.en?.name ?? ''),
    );
  }

  private async hasSlug(kind: TermKind, slug: string): Promise<boolean> {
    const terms = await this.repository.list(kind, { includeDeleted: true });
    return terms.some((term) =>
      term.translations.some(
        (translation) => translation.languageCode === 'en' && translation.slug === slug,
      ),
    );
  }
}
