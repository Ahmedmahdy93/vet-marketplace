import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import {
  OrganizationAdministration,
  type StaffOrganizationView,
} from '../application/organization-admin.js';
import type { StaffOrganizationRow } from '../application/ports.js';
import { addressBody } from './addresses.controller.js';
import {
  AdminOrganizationListQuery,
  AdminOrganizationPageResponse,
  AdminOrganizationResponse,
  type AdminOrganizationSummaryResponse,
  BlockOrganizationRequest,
  OrganizationIdParam,
  UnblockOrganizationRequest,
} from './schemas.js';

function summaryBody(row: StaffOrganizationRow): z.infer<typeof AdminOrganizationSummaryResponse> {
  const organization = row.organization;
  return {
    id: organization.id,
    name: organization.name,
    buyerType: organization.buyerType,
    taxNumber: organization.taxNumber,
    verificationStatus: organization.verificationStatus,
    status: organization.status,
    memberCount: row.memberCount,
    createdAt: organization.createdAt.toISOString(),
  };
}

function adminOrganizationBody(
  view: StaffOrganizationView,
): z.infer<typeof AdminOrganizationResponse> {
  const organization = view.organization;
  return {
    id: organization.id,
    name: organization.name,
    buyerType: organization.buyerType,
    taxNumber: organization.taxNumber,
    verificationStatus: organization.verificationStatus,
    status: organization.status,
    blockedReason: organization.blockedReason,
    version: organization.version,
    createdAt: organization.createdAt.toISOString(),
    documentCount: view.documentCount,
    members: view.members.map((member) => ({
      userId: member.userId,
      name: member.name,
      role: member.role,
      joinedAt: member.joinedAt.toISOString(),
      accountStatus: member.accountStatus,
    })),
    addresses: view.addresses.map(addressBody),
    verificationChanges: view.verificationChanges.map((change) => ({
      fromStatus: change.fromStatus,
      toStatus: change.toStatus,
      source: change.source,
      reason: change.reason,
      at: change.createdAt.toISOString(),
    })),
    statusChanges: view.statusChanges.map((change) => ({
      fromStatus: change.fromStatus,
      toStatus: change.toStatus,
      reason: change.reason,
      changedBy: change.changedBy,
      at: change.createdAt.toISOString(),
    })),
  };
}

/** Staff side of buyers: every organization for ops, blocking and unblocking for admins. */
@Controller('admin/organizations')
@ApiBearerAuth()
export class AdminOrganizationsController {
  constructor(private readonly administration: OrganizationAdministration) {}

  @Get()
  @Roles('ops')
  @ApiOperation({
    summary: 'Buyer organizations',
    description:
      'Newest first, with how many members each has. Filter by part of the name or the whole tax number (q), buyer type, verification status and status (blocked). Their orders are on the orders desk, GET /v1/admin/orders?organizationId=.',
  })
  @ApiOkResponse({ description: 'A page.', standardSchema: AdminOrganizationPageResponse })
  async list(
    @Query({ schema: AdminOrganizationListQuery })
    query: z.infer<typeof AdminOrganizationListQuery>,
  ): Promise<z.infer<typeof AdminOrganizationPageResponse>> {
    const page = await this.administration.list(query);
    return { organizations: page.organizations.map(summaryBody), nextCursor: page.nextCursor };
  }

  @Get(':organizationId')
  @Roles('ops')
  @ApiOperation({
    summary: 'A buyer organization, for staff',
    description:
      'Its members (display names, roles and whether their account may sign in; never contact data), addresses, verification history and every block. 404 common.not_found.',
  })
  @ApiOkResponse({ description: 'The organization.', standardSchema: AdminOrganizationResponse })
  async get(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
  ): Promise<z.infer<typeof AdminOrganizationResponse>> {
    return adminOrganizationBody(await this.administration.get(organizationId));
  }

  @Post(':organizationId/block')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Block an organization',
    description:
      'It can no longer check out, ask for quotes or accept one (403 organizations.organization_blocked); its members still sign in, read their orders, pay for them and open claims, and they read the reason. Orders already placed go on; cancel them from the orders desk if needed. 409 common.version_conflict, 409 organizations.invalid_status_transition when it is blocked already.',
  })
  @ApiOkResponse({
    description: 'The organization, blocked.',
    standardSchema: AdminOrganizationResponse,
  })
  async block(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Body({ schema: BlockOrganizationRequest }) body: z.infer<typeof BlockOrganizationRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof AdminOrganizationResponse>> {
    return adminOrganizationBody(await this.administration.block(principal, organizationId, body));
  }

  @Post(':organizationId/unblock')
  @HttpCode(200)
  @Roles('admin')
  @ApiOperation({
    summary: 'Unblock an organization',
    description:
      'It may buy again. 409 common.version_conflict, 409 organizations.invalid_status_transition when it is not blocked.',
  })
  @ApiOkResponse({
    description: 'The organization, active.',
    standardSchema: AdminOrganizationResponse,
  })
  async unblock(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Body({ schema: UnblockOrganizationRequest }) body: z.infer<typeof UnblockOrganizationRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof AdminOrganizationResponse>> {
    return adminOrganizationBody(
      await this.administration.unblock(principal, organizationId, body),
    );
  }
}
