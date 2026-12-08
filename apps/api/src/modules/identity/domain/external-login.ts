/** Sign-in providers we accept ID tokens from (see "API" in the architecture doc). */
export const SOCIAL_PROVIDERS = ['google', 'apple'] as const;

export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];

/** What a verified ID token says about the person. */
export interface VerifiedIdentity {
  readonly provider: SocialProvider;
  /** The provider's stable id for the person; never an email. */
  readonly subject: string;
  /** Lowercased, or null when the token carries none. */
  readonly email: string | null;
  /** Only a verified email may create or join an account. */
  readonly emailVerified: boolean;
  /** Google puts the name in the token; Apple hands it to the client once, so it arrives in the request. */
  readonly name: string | null;
}
