import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { Public } from '../../../shared/auth/decorators.js';
import { Languages } from '../application/languages.js';
import { LanguageListResponse } from './schemas.js';

@Controller('languages')
export class LanguagesController {
  constructor(private readonly languages: Languages) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: "The platform's languages",
    description:
      'The active languages in display order, with the default and which ones a product must be translated into before publishing. Admin screens that edit translations show one column per language.',
  })
  @ApiOkResponse({ description: 'The languages.', standardSchema: LanguageListResponse })
  async list(): Promise<z.infer<typeof LanguageListResponse>> {
    return {
      languages: (await this.languages.active()).map((language) => ({
        code: language.code,
        nativeName: language.nativeName,
        direction: language.direction,
        isDefault: language.isDefault,
        requiredForPublish: language.requiredForPublish,
      })),
    };
  }
}
