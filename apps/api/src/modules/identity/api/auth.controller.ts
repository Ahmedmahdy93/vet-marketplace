import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { z } from 'zod';
import { CurrentUser, Public } from '../../../shared/auth/decorators.js';
import type { Principal } from '../../../shared/auth/principal.js';
import { CurrentContext } from '../../../shared/context/work-context.js';
import { Account } from '../application/account.js';
import { RequestOtp, VerifyOtp } from '../application/otp-sign-in.js';
import type { ClientInfo } from '../application/ports.js';
import { RefreshSession } from '../application/refresh-session.js';
import type { SignedIn } from '../application/sessions.js';
import { SignInWithProvider } from '../application/sign-in-with-provider.js';
import { SignIn } from '../application/sign-in.js';
import { SignUp } from '../application/sign-up.js';
import type { SocialProvider } from '../domain/external-login.js';
import {
  OtpRequest,
  OtpRequestedResponse,
  OtpVerifyRequest,
  ProviderSignInRequest,
  RefreshRequest,
  SessionResponse,
  SignInRequest,
  SignUpRequest,
} from './schemas.js';

/** Twenty tries a minute from one address on the routes that take a password or a token. */
const SIGN_IN_LIMIT = { default: { limit: 20, ttl: 60_000 } };

function clientInfo(context: CurrentContext): ClientInfo {
  const current = context.get();
  return { platform: current?.platform ?? 'web', appVersion: current?.appVersion ?? null };
}

function sessionBody(signedIn: SignedIn): z.infer<typeof SessionResponse> {
  return {
    accessToken: signedIn.accessToken,
    accessTokenExpiresAt: signedIn.accessTokenExpiresAt.toISOString(),
    refreshToken: signedIn.refreshToken,
    refreshTokenExpiresAt: signedIn.refreshTokenExpiresAt.toISOString(),
    user: { ...signedIn.user, roles: [...signedIn.user.roles] },
  };
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly signUp: SignUp,
    private readonly signIn: SignIn,
    private readonly signInWithProvider: SignInWithProvider,
    private readonly otpRequest: RequestOtp,
    private readonly otpVerify: VerifyOtp,
    private readonly refresh: RefreshSession,
    private readonly account: Account,
    private readonly context: CurrentContext,
  ) {}

  @Public()
  @Post('sign-up')
  @HttpCode(202)
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({
    summary: 'Create an account',
    description:
      'Answers 202 whether or not the email or phone is already taken, so nobody can learn who has an account. Then sign in. When the account exists, its owner is messaged instead.',
  })
  @ApiAcceptedResponse({ description: 'The account exists now, or its owner was told.' })
  async create(
    @Body({ schema: SignUpRequest }) body: z.infer<typeof SignUpRequest>,
  ): Promise<void> {
    const language = this.context.get()?.language ?? 'ar';
    await this.signUp.run(body, clientInfo(this.context), language);
  }

  @Public()
  @Post('sign-in')
  @HttpCode(200)
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({
    summary: 'Sign in with an email or phone and a password',
    description:
      'Five wrong tries in 15 minutes lock the identifier for 15 minutes (429 with Retry-After). Send X-Platform (web, ios, android) and X-App-Version so the session knows its device.',
  })
  @ApiOkResponse({ description: 'Tokens and the profile.', standardSchema: SessionResponse })
  async signInWithPassword(
    @Body({ schema: SignInRequest }) body: z.infer<typeof SignInRequest>,
  ): Promise<z.infer<typeof SessionResponse>> {
    return sessionBody(await this.signIn.run(body, clientInfo(this.context)));
  }

  @Public()
  @Post('sign-in/google')
  @HttpCode(200)
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({
    summary: 'Sign in with Google',
    description:
      'Send the ID token that Google Identity Services (web) or the Google Sign-In SDK (iOS, Android) returned for one of our client ids. The first sign-in joins the account that already has the verified Google email, or opens a new one. If the client gave Google a nonce, send the same nonce. Only while the social_login switch is on.',
  })
  @ApiOkResponse({ description: 'Tokens and the profile.', standardSchema: SessionResponse })
  async signInWithGoogle(
    @Body({ schema: ProviderSignInRequest }) body: z.infer<typeof ProviderSignInRequest>,
  ): Promise<z.infer<typeof SessionResponse>> {
    return this.providerSignIn('google', body);
  }

  @Public()
  @Post('sign-in/apple')
  @HttpCode(200)
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({
    summary: 'Sign in with Apple',
    description:
      'Send the identity token from Sign in with Apple and the nonce the client generated (raw, not hashed). Apple shares the name with the client on the first sign-in only, so send it then; it is kept for a new account only. The first sign-in joins the account that already has the Apple email (a private relay address counts), or opens a new one. Only while the social_login switch is on.',
  })
  @ApiOkResponse({ description: 'Tokens and the profile.', standardSchema: SessionResponse })
  async signInWithApple(
    @Body({ schema: ProviderSignInRequest }) body: z.infer<typeof ProviderSignInRequest>,
  ): Promise<z.infer<typeof SessionResponse>> {
    return this.providerSignIn('apple', body);
  }

  @Public()
  @Post('otp/request')
  @HttpCode(202)
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({
    summary: 'Send a sign-in code by SMS',
    description:
      'Answers 202 whether or not the phone has an account, so nobody can learn who has one. One code a minute and five an hour per phone; a code works for ten minutes and five wrong tries. Only while the sms_otp switch is on.',
  })
  @ApiAcceptedResponse({ description: 'The code was sent.', standardSchema: OtpRequestedResponse })
  async requestOtp(
    @Body({ schema: OtpRequest }) body: z.infer<typeof OtpRequest>,
  ): Promise<z.infer<typeof OtpRequestedResponse>> {
    return this.otpRequest.run(body, this.context.get()?.language ?? 'ar');
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(200)
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({
    summary: 'Sign in with the SMS code',
    description:
      'Opens an account for a new phone, with the phone verified, or signs into the account that has it. Send X-Platform and X-App-Version as for a password sign-in.',
  })
  @ApiOkResponse({ description: 'Tokens and the profile.', standardSchema: SessionResponse })
  async verifyOtp(
    @Body({ schema: OtpVerifyRequest }) body: z.infer<typeof OtpVerifyRequest>,
  ): Promise<z.infer<typeof SessionResponse>> {
    const language = this.context.get()?.language ?? 'ar';
    return sessionBody(await this.otpVerify.run(body, clientInfo(this.context), language));
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @Throttle(SIGN_IN_LIMIT)
  @ApiOperation({
    summary: 'Trade a refresh token for new tokens',
    description: 'Each refresh token works once. Using one twice signs the whole session out.',
  })
  @ApiOkResponse({ description: 'New tokens and the profile.', standardSchema: SessionResponse })
  async refreshTokens(
    @Body({ schema: RefreshRequest }) body: z.infer<typeof RefreshRequest>,
  ): Promise<z.infer<typeof SessionResponse>> {
    return sessionBody(await this.refresh.run(body.refreshToken));
  }

  private async providerSignIn(
    provider: SocialProvider,
    body: z.infer<typeof ProviderSignInRequest>,
  ): Promise<z.infer<typeof SessionResponse>> {
    const language = this.context.get()?.language ?? 'ar';
    return sessionBody(
      await this.signInWithProvider.run(provider, body, clientInfo(this.context), language),
    );
  }

  @Post('sign-out')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Sign out of this session' })
  @ApiNoContentResponse({ description: 'The session and its refresh tokens no longer work.' })
  async signOut(@CurrentUser() principal: Principal): Promise<void> {
    await this.account.signOut(principal, false);
  }

  @Post('sign-out-all')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Sign out of every device' })
  @ApiNoContentResponse({ description: 'Every session of the user no longer works.' })
  async signOutEverywhere(@CurrentUser() principal: Principal): Promise<void> {
    await this.account.signOut(principal, true);
  }
}
