import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { Roles } from '../../../shared/auth/decorators.js';
import { UserDirectory } from '../application/user-directory.js';
import { UserIdsQuery, UserNameListResponse } from './schemas.js';

/** What staff screens may learn about other users: display names, never contact data. */
@Controller('admin/users')
@ApiBearerAuth()
export class AdminUsersController {
  constructor(private readonly directory: UserDirectory) {}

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
}
