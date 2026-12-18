import { DomainError } from '@vet/contracts';
import type { Principal } from '../../../shared/auth/principal.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import {
  canSubmitVerification,
  type Membership,
  type Organization,
  type VerificationChange,
  type VerificationDecision,
  type VerificationStatus,
} from '../domain/organization.js';
import type {
  DocumentsRepository,
  EventPublisher,
  FeatureCheck,
  OrganizationsRepository,
  PendingVerification,
  VerificationChangesRepository,
} from './ports.js';

export interface VerificationView {
  readonly status: VerificationStatus;
  /** Oldest first. */
  readonly changes: readonly VerificationChange[];
}

export interface VerificationDecisionInput {
  readonly decision: VerificationDecision;
  /** Required for a rejection; the buyer sees it. */
  readonly reason?: string | undefined;
}

/**
 * Buyer verification (architecture doc, "Extensibility": a staff decision behind the
 * `buyer_verification` switch). An owner of a clinic, pet shop or farm asks once documents are
 * attached; staff approve, or reject with a reason, and a rejected buyer may ask again. Every step
 * is a row of `verification_changes`; approval publishes `organizations.BuyerVerified`, which the
 * checkout rule for regulated products will read. `isVerified` and `awaitsVerification` are the
 * interface for other modules.
 */
export class BuyerVerification {
  constructor(
    private readonly organizations: OrganizationsRepository,
    private readonly documents: DocumentsRepository,
    private readonly changes: VerificationChangesRepository,
    private readonly features: FeatureCheck,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  /** For other modules: whether the organization passed verification. */
  async isVerified(organizationId: string): Promise<boolean> {
    const organization = await this.organizations.findById(organizationId);
    return organization?.verificationStatus === 'verified';
  }

  /**
   * For other modules, while the `buyer_verification` switch is on: whether the organization must
   * be verified before it orders or asks for prices. Only a clinic, pet shop or farm waits for
   * staff; a consumer is never verified (422 `organizations.consumer_not_verifiable`), so it never
   * waits, and an unknown organization is left to the caller's own checks.
   */
  async awaitsVerification(organizationId: string): Promise<boolean> {
    const organization = await this.organizations.findById(organizationId);
    if (organization === undefined || organization.buyerType === 'consumer') return false;
    return organization.verificationStatus !== 'verified';
  }

  /** 404 `common.not_found` for an unknown organization. */
  async get(organizationId: string): Promise<Organization> {
    const organization = await this.organizations.findById(organizationId);
    if (organization === undefined) throw new DomainError('common.not_found');
    return organization;
  }

  async view(organizationId: string): Promise<VerificationView> {
    const organization = await this.get(organizationId);
    return {
      status: organization.verificationStatus,
      changes: await this.changes.list(organizationId),
    };
  }

  /** Owners only (the caller checked). */
  async submit(actor: Membership, now: Date = new Date()): Promise<VerificationView> {
    await this.features.assertEnabled('buyer_verification');
    return this.uow.run(async () => {
      const organization = await this.get(actor.organizationId);
      if (organization.buyerType === 'consumer') {
        throw new DomainError('organizations.consumer_not_verifiable');
      }
      if (!canSubmitVerification(organization.verificationStatus)) {
        throw new DomainError('organizations.verification_not_submittable');
      }
      if ((await this.documents.count(organization.id)) === 0) {
        throw new DomainError('organizations.verification_needs_documents');
      }
      const updated = await this.organizations.setVerificationStatus(
        organization.id,
        organization.verificationStatus,
        'pending',
        now,
      );
      if (updated === undefined)
        throw new DomainError('organizations.verification_not_submittable');
      await this.changes.insert({
        organizationId: organization.id,
        fromStatus: organization.verificationStatus,
        toStatus: 'pending',
        source: 'buyer',
        changedBy: actor.userId,
        reason: null,
      });
      await this.publish('organizations.BuyerVerificationRequested', updated);
      return { status: updated.verificationStatus, changes: await this.changes.list(updated.id) };
    });
  }

  /** The staff queue: buyers awaiting a decision, oldest request first. */
  listPending(limit = 100): Promise<readonly PendingVerification[]> {
    return this.organizations.listPendingVerification(limit);
  }

  /** Staff only (the route checked). */
  async decide(
    principal: Principal,
    organizationId: string,
    input: VerificationDecisionInput,
    now: Date = new Date(),
  ): Promise<VerificationView> {
    const reason = input.reason?.trim() ?? '';
    if (input.decision === 'rejected' && reason === '') {
      throw new DomainError('organizations.rejection_needs_reason');
    }
    return this.uow.run(async () => {
      const organization = await this.get(organizationId);
      const updated =
        organization.verificationStatus === 'pending'
          ? await this.organizations.setVerificationStatus(
              organization.id,
              'pending',
              input.decision,
              now,
            )
          : undefined;
      if (updated === undefined) throw new DomainError('organizations.verification_not_pending');
      await this.changes.insert({
        organizationId: organization.id,
        fromStatus: 'pending',
        toStatus: input.decision,
        source: 'staff',
        changedBy: principal.userId,
        reason: reason === '' ? null : reason,
      });
      await this.publish(
        input.decision === 'verified'
          ? 'organizations.BuyerVerified'
          : 'organizations.BuyerVerificationRejected',
        updated,
      );
      await this.events.publish(
        auditEvent({
          module: 'organizations',
          aggregateId: updated.id,
          sequenceNumber: updated.version,
          record: {
            action: 'organization.verification_decided',
            entityType: 'organizations.organization',
            entityId: updated.id,
            changedFields: ['verificationStatus'],
            before: { verificationStatus: 'pending' },
            after: { verificationStatus: input.decision },
          },
        }),
      );
      return { status: updated.verificationStatus, changes: await this.changes.list(updated.id) };
    });
  }

  /** Ids and codes only: the reason stays in the table, where the buyer reads it. */
  private publish(type: string, organization: Organization): Promise<string> {
    return this.events.publish({
      type,
      aggregateType: 'organization',
      aggregateId: organization.id,
      sequenceNumber: organization.version,
      payload: { organizationId: organization.id, buyerType: organization.buyerType },
    });
  }
}
