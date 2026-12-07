import { DomainError } from '@vet/contracts';
import type { Principal } from '../../../shared/auth/principal.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import {
  type BuyerType,
  type MemberRole,
  type Membership,
  normalizeTaxNumber,
  type Organization,
} from '../domain/organization.js';
import type { EventPublisher, MembersRepository, OrganizationsRepository } from './ports.js';

export interface CreateOrganizationInput {
  readonly name: string;
  readonly buyerType: BuyerType;
  readonly taxNumber?: string | undefined;
}

export interface UpdateOrganizationInput {
  readonly name?: string | undefined;
  /** Null clears it. */
  readonly taxNumber?: string | null | undefined;
  /** The version the client read. */
  readonly version: number;
}

/** An organization as one of its members sees it. */
export interface OrganizationView extends Organization {
  readonly role: MemberRole;
}

function taxNumberFor(buyerType: BuyerType, raw: string | undefined): string | null {
  if (raw === undefined) return null;
  if (buyerType === 'consumer') throw new DomainError('organizations.consumer_has_no_tax_number');
  const taxNumber = normalizeTaxNumber(raw);
  if (taxNumber === undefined) throw new DomainError('organizations.invalid_tax_number');
  return taxNumber;
}

/** Buyer organizations: created by their first owner, read and changed by their members. */
export class Organizations {
  constructor(
    private readonly organizations: OrganizationsRepository,
    private readonly members: MembersRepository,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  async create(principal: Principal, input: CreateOrganizationInput): Promise<OrganizationView> {
    const taxNumber = taxNumberFor(input.buyerType, input.taxNumber);
    return this.uow.run(async () => {
      const organization = await this.organizations.insert({
        name: input.name.trim(),
        buyerType: input.buyerType,
        taxNumber,
      });
      const membership = await this.members.insert({
        organizationId: organization.id,
        userId: principal.userId,
        role: 'owner',
      });
      await this.events.publish({
        type: 'organizations.OrganizationCreated',
        aggregateType: 'organization',
        aggregateId: organization.id,
        sequenceNumber: organization.version,
        payload: {
          organizationId: organization.id,
          buyerType: organization.buyerType,
          ownerUserId: principal.userId,
        },
      });
      return { ...organization, role: membership.role };
    });
  }

  /** The organizations the caller belongs to. */
  async listMine(principal: Principal): Promise<readonly OrganizationView[]> {
    const memberships = await this.members.listForUser(principal.userId);
    if (memberships.length === 0) return [];
    const organizations = await this.organizations.findByIds(
      memberships.map((membership) => membership.organizationId),
    );
    return memberships.flatMap((membership) => {
      const organization = organizations.find((found) => found.id === membership.organizationId);
      return organization === undefined ? [] : [{ ...organization, role: membership.role }];
    });
  }

  async get(membership: Membership): Promise<OrganizationView> {
    const organization = await this.organizations.findById(membership.organizationId);
    if (organization === undefined) throw new DomainError('common.not_found');
    return { ...organization, role: membership.role };
  }

  /** 409 `common.version_conflict` when the organization changed since the client read it. */
  async update(
    membership: Membership,
    input: UpdateOrganizationInput,
    now: Date = new Date(),
  ): Promise<OrganizationView> {
    return this.uow.run(async () => {
      const current = await this.organizations.findById(membership.organizationId);
      if (current === undefined) throw new DomainError('common.not_found');
      const taxNumber =
        input.taxNumber === undefined || input.taxNumber === null
          ? input.taxNumber
          : taxNumberFor(current.buyerType, input.taxNumber);
      const updated = await this.organizations.update(
        current.id,
        { name: input.name?.trim(), taxNumber },
        input.version,
        now,
      );
      if (updated === undefined) throw new DomainError('common.version_conflict');
      return { ...updated, role: membership.role };
    });
  }
}
