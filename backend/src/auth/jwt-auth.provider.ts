import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, JwtBearerProvider, type JwtClaims } from '@nestjs/authentication';
import { finishAfterResponse } from '../runtime.js';
import { UsersRepository, type User } from '../users/users.repository.js';

/** An account is noted as in use at most this often. */
const SEEN_EVERY_MS = 60_000;

/**
 * Authenticates `Authorization: Bearer <access token>`. The user is loaded on every
 * request, so a deleted or suspended account stops working at once, not when the token expires.
 */
@Injectable()
export class JwtAuth extends JwtBearerProvider<User> {
  constructor(
    private readonly users: UsersRepository,
    registry: AuthenticationRegistry,
  ) {
    super(); // verifies with the module's accessToken options
    registry.registerProvider(this);
  }

  async validate({ sub }: JwtClaims) {
    const user = sub ? await this.users.findById(sub) : null;
    // A suspended account stops working at once, like a deleted one.
    if (!user || user.suspended || user.closing) return null;
    // Who is online: noted to the minute, in the background, so reading never waits on it.
    if (!user.lastSeenAt || Date.now() - user.lastSeenAt.getTime() > SEEN_EVERY_MS) finishAfterResponse(this.users.touchLastSeen(user.id).catch(() => undefined));
    return user;
  }
}
