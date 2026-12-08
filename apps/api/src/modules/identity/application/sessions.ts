import type { Principal } from '../../../shared/auth/principal.js';
import { uuidv7 } from '../../../shared/ids/uuidv7.js';
import type { User } from '../domain/user.js';
import type { Consents } from './consents.js';
import type {
  ClientInfo,
  SessionSettings,
  SessionsRepository,
  TokenIssuer,
  UsersRepository,
} from './ports.js';
import { type Profile, profileOf } from './profile.js';
import { newRefreshToken } from './tokens.js';

/** What sign-in and refresh hand back. */
export interface SignedIn {
  readonly accessToken: string;
  readonly accessTokenExpiresAt: Date;
  readonly refreshToken: string;
  readonly refreshTokenExpiresAt: Date;
  readonly user: Profile;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Opens a session for a user who just proved who they are. Runs inside the caller's unit of work. */
export class SessionOpener {
  constructor(
    private readonly users: UsersRepository,
    private readonly sessions: SessionsRepository,
    private readonly tokens: TokenIssuer,
    private readonly settings: SessionSettings,
    private readonly consents: Consents,
  ) {}

  async open(user: User, client: ClientInfo, now: Date): Promise<SignedIn> {
    const sessionId = uuidv7();
    const refresh = newRefreshToken();
    const refreshTokenExpiresAt = new Date(
      now.getTime() + this.settings.refreshTokenTtlDays * DAY_MS,
    );
    await this.sessions.create(
      {
        id: sessionId,
        userId: user.id,
        platform: client.platform,
        appVersion: client.appVersion,
        expiresAt: new Date(now.getTime() + this.settings.sessionTtlDays * DAY_MS),
      },
      { hash: refresh.hash, expiresAt: refreshTokenExpiresAt },
    );
    if (client.visitorId !== null) {
      await this.consents.adoptVisitorChoices(client.visitorId, user.id, client.platform, now);
    }
    return this.signedIn(user, sessionId, refresh.token, refreshTokenExpiresAt);
  }

  /** The next token pair of an existing session. */
  async continueSession(user: User, sessionId: string, now: Date): Promise<SignedIn> {
    const refresh = newRefreshToken();
    const refreshTokenExpiresAt = new Date(
      now.getTime() + this.settings.refreshTokenTtlDays * DAY_MS,
    );
    await this.sessions.addRefreshToken(
      sessionId,
      { hash: refresh.hash, expiresAt: refreshTokenExpiresAt },
      now,
    );
    return this.signedIn(user, sessionId, refresh.token, refreshTokenExpiresAt);
  }

  private async signedIn(
    user: User,
    sessionId: string,
    refreshToken: string,
    refreshTokenExpiresAt: Date,
  ): Promise<SignedIn> {
    const role = await this.users.staffRoleOf(user.id);
    const principal: Principal = {
      userId: user.id,
      sessionId,
      roles: role === undefined ? [] : [role],
      language: user.preferredLanguage,
    };
    const access = await this.tokens.issue(principal);
    return {
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt,
      refreshToken,
      refreshTokenExpiresAt,
      user: profileOf(user, role),
    };
  }
}
