import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { Percent } from '@vet/money';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { Settings } from '../application/settings.js';
import type { PlatformSettings } from '../domain/settings.js';
import { SettingsResponse, UpdateSettingsRequest } from './schemas.js';

function body(settings: PlatformSettings): z.infer<typeof SettingsResponse> {
  return {
    defaultCommissionPercent: settings.defaultCommissionPercent.toJSON(),
    promoMonths: settings.promoMonths,
    claimWindowDays: settings.claimWindowDays,
    settlementGraceDays: settings.settlementGraceDays,
    orderAcceptHours: settings.orderAcceptHours,
    settlementDueDays: settings.settlementDueDays,
    version: settings.version,
    updatedAt: settings.updatedAt.toISOString(),
    updatedBy: settings.updatedBy,
  };
}

@Controller('admin/settings')
@ApiBearerAuth()
export class AdminSettingsController {
  constructor(private readonly settings: Settings) {}

  @Get()
  @Roles('ops')
  @ApiOperation({ summary: 'The platform settings' })
  @ApiOkResponse({
    description: 'Every setting, with the version to send back.',
    standardSchema: SettingsResponse,
  })
  async current(): Promise<z.infer<typeof SettingsResponse>> {
    return body(await this.settings.current());
  }

  @Put()
  @Roles('admin')
  @ApiOperation({
    summary: 'Change platform settings',
    description:
      'Send the version read with GET; a stale one answers 409 common.version_conflict. A missing setting keeps its value. Every change is recorded in the audit log with the admin as its actor.',
  })
  @ApiOkResponse({
    description: 'The settings after the change.',
    standardSchema: SettingsResponse,
  })
  async update(
    @Body({ schema: UpdateSettingsRequest }) request: z.infer<typeof UpdateSettingsRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof SettingsResponse>> {
    const { version, defaultCommissionPercent, ...rest } = request;
    const updated = await this.settings.update(
      {
        ...rest,
        defaultCommissionPercent:
          defaultCommissionPercent === undefined ? undefined : Percent.of(defaultCommissionPercent),
      },
      version,
      principal.userId,
    );
    return body(updated);
  }
}
