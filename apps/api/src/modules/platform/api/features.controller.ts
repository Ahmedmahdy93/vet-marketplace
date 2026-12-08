import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { Public } from '../../../shared/auth/decorators.js';
import { FeatureSwitches } from '../application/feature-switches.js';
import { FeaturesResponse } from './schemas.js';

@Controller('features')
export class FeaturesController {
  constructor(private readonly features: FeatureSwitches) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Which optional features are on',
    description:
      'Clients show sign-in with Google and Apple, the SMS code option, quotes and the buyer verification step only while the switch is on. Staff flip switches under /v1/admin/features.',
  })
  @ApiOkResponse({ description: 'Every switch and its state.', standardSchema: FeaturesResponse })
  list(): Promise<z.infer<typeof FeaturesResponse>> {
    return this.features.snapshot();
  }
}
