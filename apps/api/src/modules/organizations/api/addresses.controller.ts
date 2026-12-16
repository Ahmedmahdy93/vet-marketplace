import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { Addresses } from '../application/addresses.js';
import type { Address } from '../domain/organization.js';
import { OrganizationScope } from './organization-scope.js';
import {
  AddressIdParam,
  AddressListResponse,
  AddressRequest,
  AddressResponse,
  OrganizationIdParam,
  UpdateAddressRequest,
} from './schemas.js';

export function addressBody(address: Address): z.infer<typeof AddressResponse> {
  return {
    id: address.id,
    label: address.label,
    regionCode: address.regionCode,
    city: address.city,
    addressLine: address.addressLine,
    contactName: address.contactName,
    phone: address.phone,
    isDefault: address.isDefault,
    createdAt: address.createdAt.toISOString(),
  };
}

/** Delivery addresses of one of the caller's organizations; another organization's answer 404. */
@Controller('organizations/:organizationId/addresses')
@ApiBearerAuth()
export class AddressesController {
  constructor(
    private readonly addresses: Addresses,
    private readonly scope: OrganizationScope,
  ) {}

  @Get()
  @ApiOperation({ summary: 'The delivery addresses', description: 'The default first.' })
  @ApiOkResponse({ description: 'The addresses.', standardSchema: AddressListResponse })
  async list(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof AddressListResponse>> {
    await this.scope.enter(principal, organizationId);
    return { addresses: (await this.addresses.list(organizationId)).map(addressBody) };
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Add a delivery address',
    description:
      'The governorate must be one of GET /v1/regions. The first address becomes the default; isDefault moves the default here.',
  })
  @ApiCreatedResponse({ description: 'The address.', standardSchema: AddressResponse })
  async add(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Body({ schema: AddressRequest }) body: z.infer<typeof AddressRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof AddressResponse>> {
    await this.scope.enter(principal, organizationId);
    return addressBody(await this.addresses.add(organizationId, body));
  }

  @Patch(':addressId')
  @ApiOperation({ summary: 'Change a delivery address' })
  @ApiOkResponse({ description: 'The address as it is now.', standardSchema: AddressResponse })
  async update(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('addressId', { schema: AddressIdParam }) addressId: string,
    @Body({ schema: UpdateAddressRequest }) body: z.infer<typeof UpdateAddressRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof AddressResponse>> {
    await this.scope.enter(principal, organizationId);
    return addressBody(await this.addresses.update(organizationId, addressId, body));
  }

  @Delete(':addressId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a delivery address' })
  @ApiNoContentResponse({ description: 'Removed.' })
  async remove(
    @Param('organizationId', { schema: OrganizationIdParam }) organizationId: string,
    @Param('addressId', { schema: AddressIdParam }) addressId: string,
    @CurrentUser() principal: Principal,
  ): Promise<void> {
    await this.scope.enter(principal, organizationId);
    await this.addresses.remove(organizationId, addressId);
  }
}
