import { DomainError } from '@vet/contracts';
import type { Principal, StaffRole } from '../../../shared/auth/principal.js';
import type { UnitOfWork } from '../../../shared/database/unit-of-work.js';
import { auditEvent } from '../../../shared/events/audit.js';
import type { StaffSetStatus, User, UserStatusChange } from '../domain/user.js';
import type {
  EventPublisher,
  SessionsRepository,
  UsersRepository,
  UserStatusChangesRepository,
} from './ports.js';

/** An account as staff see it: no contact data, the staff steps on it, when it was last used. */
export interface StaffUserView {
  readonly id: string;
  /** Null when the person set none, or once erased. */
  readonly name: string | null;
  readonly status: User['status'];
  readonly version: number;
  readonly staffRole: StaffRole | undefined;
  readonly lastSeenAt: Date | null;
  /** Oldest first. */
  readonly statusChanges: readonly UserStatusChange[];
}

export interface StatusStepInput {
  /** The version staff read; 409 `common.version_conflict` when it moved since. */
  readonly version: number;
  /** Required to suspend (the schema checks); staff read it, the person does not. */
  readonly reason?: string | undefined;
}

/**
 * Staff blocking accounts (spec, "Admin and operations": block accounts). Suspending moves an
 * active account to suspended and signs out every session (reason `staff`); sign-in, refresh,
 * SMS codes and password reset then answer 403 `identity.account_suspended`, and an access token
 * already out lapses within its 15 minutes. Reinstating moves it back. Each step is a row of
 * `user_status_changes` and publishes `identity.UserSuspended`/`UserReinstated` (the user's id
 * only) and `identity.AuditRecorded`. Staff cannot suspend themselves.
 */
export class UserAdministration {
  constructor(
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
    private readonly changes: UserStatusChangesRepository,
    private readonly uow: UnitOfWork,
    private readonly events: EventPublisher,
  ) {}

  /** 404 `common.not_found` for an unknown id; an erased account reads with its status and no name. */
  async get(userId: string): Promise<StaffUserView> {
    const user = await this.users.findById(userId);
    if (user === undefined) throw new DomainError('common.not_found');
    return this.view(user);
  }

  suspend(
    principal: Principal,
    userId: string,
    input: StatusStepInput,
    now: Date = new Date(),
  ): Promise<StaffUserView> {
    if (principal.userId === userId) throw new DomainError('identity.cannot_suspend_self');
    return this.step(principal, userId, input, 'suspended', now);
  }

  reinstate(
    principal: Principal,
    userId: string,
    input: StatusStepInput,
    now: Date = new Date(),
  ): Promise<StaffUserView> {
    return this.step(principal, userId, input, 'active', now);
  }

  private step(
    principal: Principal,
    userId: string,
    input: StatusStepInput,
    to: StaffSetStatus,
    now: Date,
  ): Promise<StaffUserView> {
    const from: StaffSetStatus = to === 'suspended' ? 'active' : 'suspended';
    const reason = input.reason?.trim() ?? '';
    return this.uow.run(async () => {
      const user = await this.users.findById(userId);
      if (user === undefined) throw new DomainError('common.not_found');
      if (user.version !== input.version) throw new DomainError('common.version_conflict');
      if (user.status !== from) {
        throw new DomainError('identity.invalid_status_transition', { status: user.status, to });
      }
      const updated = await this.users.setStatus(user.id, from, to, input.version, now);
      if (updated === undefined) throw new DomainError('common.version_conflict');
      if (to === 'suspended') await this.sessions.revokeUserSessions(user.id, 'staff', now);
      await this.changes.insert({
        userId: user.id,
        fromStatus: from,
        toStatus: to,
        reason: reason === '' ? null : reason,
        changedBy: principal.userId,
      });
      await this.events.publish({
        type: to === 'suspended' ? 'identity.UserSuspended' : 'identity.UserReinstated',
        aggregateType: 'user',
        aggregateId: user.id,
        sequenceNumber: updated.version,
        payload: { userId: user.id },
      });
      await this.events.publish(
        auditEvent({
          module: 'identity',
          aggregateId: user.id,
          sequenceNumber: updated.version,
          record: {
            action: to === 'suspended' ? 'user.suspended' : 'user.reinstated',
            entityType: 'identity.user',
            entityId: user.id,
            changedFields: ['status'],
            before: { status: from },
            after: { status: to },
          },
        }),
      );
      return this.view(updated);
    });
  }

  private async view(user: User): Promise<StaffUserView> {
    const [staffRole, lastSeenAt, statusChanges] = await Promise.all([
      this.users.staffRoleOf(user.id),
      this.sessions.lastSeenAt(user.id),
      this.changes.list(user.id),
    ]);
    return {
      id: user.id,
      name: user.name,
      status: user.status,
      version: user.version,
      staffRole,
      lastSeenAt,
      statusChanges,
    };
  }
}
