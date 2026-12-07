import { DomainError, normalizePhone } from '@vet/contracts';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import type { Address } from '../domain/organization.js';
import type { AddressChanges, AddressesRepository, RegionCheck } from './ports.js';

export interface AddressInput {
  readonly label?: string | null | undefined;
  readonly regionCode: string;
  readonly city: string;
  readonly addressLine: string;
  readonly contactName: string;
  readonly phone: string;
  /** The first address of an organization is the default whatever this says. */
  readonly isDefault?: boolean | undefined;
}

export interface AddressChangesInput {
  readonly label?: string | null | undefined;
  readonly regionCode?: string | undefined;
  readonly city?: string | undefined;
  readonly addressLine?: string | undefined;
  readonly contactName?: string | undefined;
  readonly phone?: string | undefined;
  readonly isDefault?: boolean | undefined;
}

/** Delivery addresses of an organization; the caller's membership was checked before. */
export class Addresses {
  constructor(
    private readonly addresses: AddressesRepository,
    private readonly regions: RegionCheck,
    private readonly uow: UnitOfWork,
  ) {}

  list(organizationId: string): Promise<readonly Address[]> {
    return this.addresses.list(organizationId);
  }

  async add(organizationId: string, input: AddressInput): Promise<Address> {
    await this.checkRegion(input.regionCode);
    const phone = checkPhone(input.phone);
    return this.uow.run(async () => {
      const existing = await this.addresses.list(organizationId);
      const isDefault = existing.length === 0 || input.isDefault === true;
      if (isDefault) await this.addresses.clearDefault(organizationId);
      return this.addresses.insert({
        organizationId,
        label: input.label ?? null,
        regionCode: input.regionCode,
        city: input.city.trim(),
        addressLine: input.addressLine.trim(),
        contactName: input.contactName.trim(),
        phone,
        isDefault,
      });
    });
  }

  async update(
    organizationId: string,
    addressId: string,
    input: AddressChangesInput,
    now: Date = new Date(),
  ): Promise<Address> {
    await this.checkRegion(input.regionCode);
    const phone = input.phone === undefined ? undefined : checkPhone(input.phone);
    const changes: AddressChanges = {
      ...(input.label === undefined ? {} : { label: input.label }),
      ...(input.regionCode === undefined ? {} : { regionCode: input.regionCode }),
      ...(input.city === undefined ? {} : { city: input.city.trim() }),
      ...(input.addressLine === undefined ? {} : { addressLine: input.addressLine.trim() }),
      ...(input.contactName === undefined ? {} : { contactName: input.contactName.trim() }),
      ...(phone === undefined ? {} : { phone }),
      ...(input.isDefault === undefined ? {} : { isDefault: input.isDefault }),
    };
    return this.uow.run(async () => {
      if (input.isDefault === true) await this.addresses.clearDefault(organizationId);
      const updated = await this.addresses.update(organizationId, addressId, changes, now);
      if (updated === undefined) throw new DomainError('common.not_found');
      return updated;
    });
  }

  async remove(organizationId: string, addressId: string): Promise<void> {
    await this.uow.run(async () => {
      const deleted = await this.addresses.delete(organizationId, addressId);
      if (!deleted) throw new DomainError('common.not_found');
    });
  }

  /** The governorate must be an active one; checked before the transaction. */
  private async checkRegion(code: string | undefined): Promise<void> {
    if (code !== undefined && !(await this.regions.isActive(code))) {
      throw new DomainError('organizations.unknown_region');
    }
  }
}

function checkPhone(raw: string): string {
  const phone = normalizePhone(raw);
  if (phone === undefined) throw new DomainError('organizations.invalid_phone');
  return phone;
}
