import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { Organizations, type OrganizationView } from '../application/organizations.js';
import { OrganizationScope } from './organization-scope.js';
import {
  CreateOrganizationRequest,
  OrganizationIdParam,
  OrganizationListResponse,
  OrganizationResponse,
  UpdateOrganizationRequest,
} from './schemas.js';

export function organizationBody(view: OrganizationView): z.infer<typeof OrganizationResponse> {
  return {
    id: view.id,
    name: view.name,
    buyerType: view.buyerType,
    taxNumber: view.taxNumber,
    verificationStatus: view.verificationStatus,
    status: view.status,
    blockedReason: view.blockedReason,
    role: view.role,
    version: view.version,
    createdAt: view.createdAt.toISOString(),
  };
}

@Controller('organizations')
@ApiBearerAuth()
export class OrganizationsController {
  constructor(
    private readonly organizations: Organizations,
    private readonly scope: OrganizationScope,
  ) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create an organization',
    description:
      'A clinic, pet shop, farm or consumer account that orders. You become its owner. Verification is a staff decision later, behind the buyer_verification switch.',
  })
  @ApiCreatedResponse({ description: 'The organization.', standardSchema: OrganizationResponse })
  async create(
    @Body({ schema: CreateOrganizationRequest }) body: z.infer<typeof CreateOrganizationRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrganizationResponse>> {
    return organizationBody(await this.organizations.create(principal, body));
  }

  @Get()
  @ApiOperation({ summary: 'The organizations you belong to' })
  @ApiOkResponse({ description: 'Your organizations.', standardSchema: OrganizationListResponse })
  async list(
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrganizationListResponse>> {
    return { organizations: (await this.organizations.listMine(principal)).map(organizationBody) };
  }

  @Get(':organizationId')
  @ApiOperation({
    summary: 'One of your organizations',
    description: 'An organization you do not belong to answers 404.',
  })
  @ApiOkResponse({ description: 'The organization.', standardSchema: OrganizationResponse })
  async get(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrganizationResponse>> {
    const membership = await this.scope.enter(principal, organizationId);
    return organizationBody(await this.organizations.get(membership));
  }

  @Patch(':organizationId')
  @ApiOperation({
    summary: 'Change the name or tax number',
    description:
      'Owners only. Send the version you read; 409 common.version_conflict when it changed since.',
  })
  @ApiOkResponse({
    description: 'The organization as it is now.',
    standardSchema: OrganizationResponse,
  })
  async update(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Body({ schema: UpdateOrganizationRequest }) body: z.infer<typeof UpdateOrganizationRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof OrganizationResponse>> {
    const membership = await this.scope.enter(principal, organizationId, 'owner');
    return organizationBody(await this.organizations.update(membership, body));
  }
}
