import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { Public } from '../../../shared/auth/decorators.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { Regions } from '../application/regions.js';
import { RegionListResponse } from './schemas.js';

@Controller('regions')
export class RegionsController {
  constructor(
    private readonly regions: Regions,
    private readonly context: CurrentContext,
  ) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: "Egypt's governorates",
    description:
      'The active governorates with their name in the response language, sorted by name. Addresses and seller delivery areas use the codes.',
  })
  @ApiOkResponse({ description: 'The governorates.', standardSchema: RegionListResponse })
  async list(): Promise<z.infer<typeof RegionListResponse>> {
    const regions = await this.regions.list(this.context.get()?.language ?? 'ar');
    return { regions: [...regions] };
  }
}
