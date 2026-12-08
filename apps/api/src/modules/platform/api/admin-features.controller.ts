import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser, Roles } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { FeatureSwitches } from '../application/feature-switches.js';
import type { FeatureSwitch } from '../domain/feature-switch.js';
import {
  FeatureSwitchKeyParam,
  FeatureSwitchListResponse,
  FeatureSwitchResponse,
  SetFeatureSwitchRequest,
} from './schemas.js';

function body(found: FeatureSwitch): z.infer<typeof FeatureSwitchResponse> {
  return {
    key: found.key,
    enabled: found.enabled,
    description: found.description,
    updatedAt: found.updatedAt.toISOString(),
    updatedBy: found.updatedBy,
  };
}

@Controller('admin/features')
@ApiBearerAuth()
export class AdminFeaturesController {
  constructor(private readonly features: FeatureSwitches) {}

  @Get()
  @Roles('ops')
  @ApiOperation({ summary: 'List the feature switches' })
  @ApiOkResponse({
    description: 'Every switch, with who last flipped it.',
    standardSchema: FeatureSwitchListResponse,
  })
  async list(): Promise<z.infer<typeof FeatureSwitchListResponse>> {
    return { switches: (await this.features.list()).map(body) };
  }

  @Put(':key')
  @Roles('admin')
  @ApiOperation({
    summary: 'Turn a feature on or off',
    description:
      'Takes effect at once for every client, without a release. A flip is recorded as a platform.FeatureToggled event with the admin as its actor.',
  })
  @ApiOkResponse({ description: 'The switch as it is now.', standardSchema: FeatureSwitchResponse })
  async set(
    @Param('key', { schema: FeatureSwitchKeyParam }) key: z.infer<typeof FeatureSwitchKeyParam>,
    @Body({ schema: SetFeatureSwitchRequest }) request: z.infer<typeof SetFeatureSwitchRequest>,
    @CurrentUser() principal: Principal,
  ): Promise<z.infer<typeof FeatureSwitchResponse>> {
    return body(await this.features.set(key, request.enabled, principal.userId));
  }
}
