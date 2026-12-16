import { def } from './definition.js';

/** Errors of the Identity module: sign-up, sign-in, sessions and passwords. */
export const identity = {
  /** Wrong email, phone or password. The same answer whether or not the account exists. */
  invalid_credentials: def(401),
  /** The access token's 15 minutes are over: refresh the session. */
  token_expired: def(401),
  /** The refresh token is unknown, expired, already used or its session was signed out. */
  session_expired: def(401),
  /** Sign-in lockout after repeated failures for one identifier. Sent with `Retry-After`. */
  too_many_attempts: def<{ retryAfterSeconds: number }>(429),
  /** The account was suspended by staff. */
  account_suspended: def(403),
  /** Neither an email address nor a phone number in E.164 or Egyptian local form. */
  invalid_identifier: def(422),
  /** Changing the password needs the current one. */
  current_password_wrong: def(422),
  /** Google or Apple vouch for no email address, so no account can be made or linked. */
  email_not_verified: def(422),
  /** Google's or Apple's signing keys could not be fetched. Sent with `Retry-After`. */
  sign_in_unavailable: def<{ retryAfterSeconds: number }>(503),
  /** Not a phone number in E.164 or Egyptian local form. */
  invalid_phone: def(422),
  /** The SMS code is wrong, expired, already used or dead after too many wrong tries. */
  invalid_otp: def(401),
  /** One code a minute and five an hour per phone. Sent with `Retry-After`. */
  otp_requested_too_often: def<{ retryAfterSeconds: number }>(429),
  /** The SMS could not be sent; the user taps resend. Sent with `Retry-After`. */
  otp_send_failed: def<{ retryAfterSeconds: number }>(503),
  /** Staff cannot suspend their own account. */
  cannot_suspend_self: def(409),
  /** Suspending needs an active account, reinstating a suspended one. */
  invalid_status_transition: def<{ status: string; to: string }>(409),
} as const;
