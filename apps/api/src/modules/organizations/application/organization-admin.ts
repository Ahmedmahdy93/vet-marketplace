import { DomainError } from '@vet/contracts';
import type { Principal } from '../../../shared/auth/principal.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import type {
  Address,
  MemberRole,
  Organization,
  OrganizationStatus,
  OrganizationStatusChange,
  VerificationChange,
} from '../domain/organization.js';
import type {
  AddressesRepository,
  DocumentsRepository,
  EventPublisher,
  MemberDirectory,
  MembersRepository,
  OrganizationsRepository,
  StaffOrganizationFilter,
  StaffOrganizationRow,
  StatusChangesRepository,
  VerificationChangesRepository,
} from './ports.js';

/** A member as staff see them: no contact data, but whether their account may sign in. */
export interface StaffMemberView {
  readonly userId: string;
  readonly name: string | null;
  readonly role: MemberRole;
  readonly joinedAt: Date;
  /** Null when the account is gone (erased since). */
  readonly accountStatus: 'active' | 'suspended' | null;
}

export interface StaffOrganizationView {
  readonly organization: Organization;
  readonly members: readonly StaffMemberView[];
  readonly addresses: readonly Address[];
  readonly documentCount: number;
  /** Oldest first. */
  readonly verificationChanges: readonly VerificationChange[];
  /** Every block and unblock, oldest first. */
  readonly statusChanges: readonly OrganizationStatusChange[];
}

export interface StaffOrganizationPage {
  readonly organizations: readonly StaffOrganizationRow[];
  readonly nextCursor: string | null;
}

export interface BlockStepInput {
  /** The version staff read; 409 `common.version_conflict` when it moved since. */
  readonly version: number;
  /** Required to block (the schema checks): the members read it. Optional to unblock. */
  readonly reason?: string | undefined;
}

/**
 * The staff side of buyers (spec, "Admin and operations": view organizations, block accounts).
 * Ops read every organization with its members, addresses, verification and blocks; admins block
 * and unblock. A blocked organization cannot check out, ask for quotes or accept one
 * (`OrganizationStanding`), while its members keep reading their orders, paying for them and
 * opening claims. Each step is a row of `status_changes`, publishes
 * `organizations.OrganizationBlocked`/`OrganizationUnblocked` (ids and codes; the reason stays in
 * the table, where the members read it) and `organizations.AuditRecorded`.
 */
export class OrganizationAdministration {
  constructor(
    private readonly organizations: OrganizationsRepository,
    private readonly members: MembersRepository,
    private readonly addresses: AddressesRepository,
    private readonly documents: DocumentsRepository,
    private readonly verificationChanges: VerificationChangesRepository,
    private readonly statusChanges: StatusChangesRepository,
    private readonly directory: MemberDirectory,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  async list(filter: StaffOrganizationFilter): Promise<StaffOrganizationPage> {
    const rows = await this.organizations.listForStaff(filter);
    const page = rows.slice(0, filter.limit);
    const last = page.at(-1);
    return {
      organizations: page,
      nextCursor: rows.length > filter.limit && last !== undefined ? last.organization.id : null,
    };
  }

  /** 404 `common.not_found` for an unknown id. */
  async get(organizationId: string): Promise<StaffOrganizationView> {
    const organization = await this.organizations.findById(organizationId);
    if (organization === undefined) throw new DomainError('common.not_found');
    return this.view(organization);
  }

  block(
    principal: Principal,
    organizationId: string,
    input: BlockStepInput,
    now: Date = new Date(),
  ): Promise<StaffOrganizationView> {
    return this.step(principal, organizationId, input, 'blocked', now);
  }

  unblock(
    principal: Principal,
    organizationId: string,
    input: BlockStepInput,
    now: Date = new Date(),
  ): Promise<StaffOrganizationView> {
    return this.step(principal, organizationId, input, 'active', now);
  }

  private step(
    principal: Principal,
    organizationId: string,
    input: BlockStepInput,
    to: OrganizationStatus,
    now: Date,
  ): Promise<StaffOrganizationView> {
    const from: OrganizationStatus = to === 'blocked' ? 'active' : 'blocked';
    const reason = input.reason?.trim() ?? '';
    return this.uow.run(async () => {
      const organization = await this.organizations.findById(organizationId);
      if (organization === undefined) throw new DomainError('common.not_found');
      if (organization.version !== input.version) throw new DomainError('common.version_conflict');
      if (organization.status !== from) {
        throw new DomainError('organizations.invalid_status_transition', {
          status: organization.status,
          to,
        });
      }
      const updated = await this.organizations.setStatus(
        organization.id,
        { from, to, blockedReason: to === 'blocked' ? reason : null },
        input.version,
        now,
      );
      if (updated === undefined) throw new DomainError('common.version_conflict');
      await this.statusChanges.insert({
        organizationId: updated.id,
        fromStatus: from,
        toStatus: to,
        reason: reason === '' ? null : reason,
        changedBy: principal.userId,
      });
      await this.events.publish({
        type:
          to === 'blocked'
            ? 'organizations.OrganizationBlocked'
            : 'organizations.OrganizationUnblocked',
        aggregateType: 'organization',
        aggregateId: updated.id,
        sequenceNumber: updated.version,
        payload: { organizationId: updated.id, buyerType: updated.buyerType },
      });
      await this.events.publish(
        auditEvent({
          module: 'organizations',
          aggregateId: updated.id,
          sequenceNumber: updated.version,
          record: {
            action: to === 'blocked' ? 'organization.blocked' : 'organization.unblocked',
            entityType: 'organizations.organization',
            entityId: updated.id,
            changedFields: ['status'],
            before: { status: from },
            after: { status: to },
          },
        }),
      );
      return this.view(updated);
    });
  }

  private async view(organization: Organization): Promise<StaffOrganizationView> {
    const [memberships, addresses, documentCount, verificationChanges, statusChanges] =
      await Promise.all([
        this.members.list(organization.id),
        this.addresses.list(organization.id),
        this.documents.count(organization.id),
        this.verificationChanges.list(organization.id),
        this.statusChanges.list(organization.id),
      ]);
    const accounts = await this.directory.accountsOf(memberships.map((member) => member.userId));
    return {
      organization,
      members: memberships.map((member) => {
        const account = accounts.get(member.userId);
        return {
          userId: member.userId,
          name: account?.name ?? null,
          role: member.role,
          joinedAt: member.joinedAt,
          accountStatus: account?.status ?? null,
        };
      }),
      addresses,
      documentCount,
      verificationChanges,
      statusChanges,
    };
  }
}
