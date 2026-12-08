import type { Language } from '@vet/i18n';
import { REGION_CODE, type RegionName } from '../domain/region.js';
import type { RegionsRepository } from './ports.js';

/**
 * Egypt's governorates, the Platform module's reference data for addresses and delivery areas.
 * Other modules bind a port of their own to this class to check a code.
 */
export class Regions {
  constructor(private readonly regions: RegionsRepository) {}

  /** Active governorates, sorted by name in `language`. */
  async list(language: Language): Promise<readonly RegionName[]> {
    const collator = new Intl.Collator(language);
    return [...(await this.regions.listActive(language))].sort((a, b) =>
      collator.compare(a.name, b.name),
    );
  }

  isActive(code: string): Promise<boolean> {
    return REGION_CODE.test(code) ? this.regions.isActive(code) : Promise.resolve(false);
  }
}
