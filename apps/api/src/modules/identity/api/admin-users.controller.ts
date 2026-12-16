import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { UserAdministration, type StaffUserView } from '../application/user-administration.js';
import { UserDirectory } from '../application/user-directory.js';
import {
  AdminUserResponse,
  ReinstateUserRequest,
  SuspendUserRequest,
  UserIdParam,
  UserIdsQuery,
  UserNameListResponse,
} from './schemas.js';

function adminUserBody(view: StaffUserView): z.infer<typeof AdminUserResponse> {
  return {
    id: view.id,
    name: view.name,
    status: view.status,
    version: view.version,
    staffRole: view.staffRole ?? null,
    lastSeenAt: view.lastSeenAt?.toISOString() ?? null,
    statusChanges: view.statusChanges.map((change) => ({
      fromStatus: change.fromStatus,
      toStatus: change.toStatus,
      reason: change.reason,
      changedBy: change.changedBy,
      at: change.createdAt.toISOString(),
    })),
  };
}

/**
 * What staff screens may learn about other users (display names and account status, never contact
 * data), and the admin's block on an account: suspend and reinstate.
 */
@Controller('admin/users')
@ApiBearerAuth()
export class AdminUsersController {
  constructor(
    private readonly directory: UserDirectory,
    private readonly administration: UserAdministration,
  ) {}

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: 'Display names of users by id',
    description:
      'For staff screens that show who did what, such as the audit log. Names only, never contact data; erased and unknown ids are left out.',
  })
  @ApiOkResponse({ description: 'The users found.', standardSchema: UserNameListResponse })
  async names(
    @Query({ schema: UserIdsQuery }) query: z.infer<typeof UserIdsQuery>,
  ): Promise<z.infer<typeof UserNameListResponse>> {
    const names = await this.directory.namesOf([...new Set(query.ids)]);
    return { users: [...names].map(([id, name]) => ({ id, name })) };
  }

  @Get(':userId')
  @Roles('ops')
  @ApiOperation({
    summary: 'An account, for staff',
    description:
      'Its display name, status, staff role, when it was last used and every suspension and reinstatement. Never the email or phone number. 404 common.not_found for an unknown id.',
  })
  @ApiOkResponse({ description: 'The account.', standardSchema: AdminUserResponse })
  async get(
    @Param('userId', { schema: UserIdParam }) userId: string,
  ): Promise<z.infer<typeof AdminUserResponse>> {
    return adminUserBody(await this.administration.get(userId));
  }

  @Post(':userId/suspend')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Suspend an account',
    description:
      'Blocks the person: every session is signed out, and sign-in, refresh, SMS codes and password reset answer 403 identity.account_suspended; an access token already out lapses within its 15 minutes. Their organizations and stores stay as they are. 409 identity.cannot_suspend_self, 409 common.version_conflict, 409 identity.invalid_status_transition when the account is not active.',
  })
  @ApiOkResponse({ description: 'The account, suspended.', standardSchema: AdminUserResponse })
  async suspend(
    @Param('userId', { schema: UserIdParam }) userId: string,
    @Body({ schema: SuspendUserRequest }) body: z.infer<typeof SuspendUserRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof AdminUserResponse>> {
    return adminUserBody(await this.administration.suspend(principal, userId, body));
  }

  @Post(':userId/reinstate')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Reinstate a suspended account',
    description:
      'The person may sign in again. 409 common.version_conflict, 409 identity.invalid_status_transition when the account is not suspended.',
  })
  @ApiOkResponse({ description: 'The account, active.', standardSchema: AdminUserResponse })
  async reinstate(
    @Param('userId', { schema: UserIdParam }) userId: string,
    @Body({ schema: ReinstateUserRequest }) body: z.infer<typeof ReinstateUserRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof AdminUserResponse>> {
    return adminUserBody(await this.administration.reinstate(principal, userId, body));
  }
}
