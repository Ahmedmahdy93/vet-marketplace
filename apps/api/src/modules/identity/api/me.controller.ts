import { Body, Controller, Get, HttpCode, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import type { z } from 'zod';
import { CurrentUser } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { Account } from '../application/account.js';
import type { Profile } from '../application/profile.js';
import {
  ChangePasswordRequest,
  EraseAccountRequest,
  ProfileResponse,
  UpdateProfileRequest,
} from './schemas.js';

function profileBody(profile: Profile): z.infer<typeof ProfileResponse> {
  return { ...profile, roles: [...profile.roles] };
}

@Controller('me')
@ApiBearerAuth()
export class MeController {
  constructor(private readonly account: Account) {}

  @Get()
  @ApiOperation({ summary: 'The signed-in user' })
  @ApiOkResponse({ description: 'The profile.', standardSchema: ProfileResponse })
  async profile(@CurrentUser() principal: Principal): Promise<z.infer<typeof ProfileResponse>> {
    return profileBody(await this.account.profile(principal));
  }

  @Patch()
  @ApiOperation({
    summary: 'Change the name or the preferred language',
    description:
      'The preferred language sets the language of messages and of the apps after sign-in.',
  })
  @ApiOkResponse({ description: 'The profile after the change.', standardSchema: ProfileResponse })
  async update(
    @CurrentUser() principal: Principal,
    @Body({ schema: UpdateProfileRequest }) body: z.infer<typeof UpdateProfileRequest>,
  ): Promise<z.infer<typeof ProfileResponse>> {
    return profileBody(await this.account.update(principal, body));
  }

  @Put('password')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Change the password',
    description: 'Needs the current password. Every other session is signed out.',
  })
  @ApiNoContentResponse({ description: 'The password changed.' })
  async changePassword(
    @CurrentUser() principal: Principal,
    @Body({ schema: ChangePasswordRequest }) body: z.infer<typeof ChangePasswordRequest>,
  ): Promise<void> {
    await this.account.changePassword(principal, body);
  }

  @Post('erasure')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Erase the account',
    description:
      'Cannot be undone. The email, phone, name and password go, every device is signed out and Google and Apple are unlinked; orders keep their delivery copies as long as tax law requires. An account with a password must send it.',
  })
  @ApiNoContentResponse({
    description: 'The account is erased. The access token still passes for its remaining minutes.',
  })
  async erase(
    @CurrentUser() principal: Principal,
    @Body({ schema: EraseAccountRequest }) body: z.infer<typeof EraseAccountRequest>,
  ): Promise<void> {
    await this.account.erase(principal, body);
  }
}
