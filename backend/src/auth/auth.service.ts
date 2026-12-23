import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PasswordHasher, TokenService, type TokenPair } from '@nestjs/authentication';
import { UsersRepository, type User } from '../users/users.repository.js';

export interface AuthResult extends TokenPair {
  user: User;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async register(email: string, password: string): Promise<AuthResult> {
    // Insert and let the unique index decide (409): a lookup first would race.
    const user = await this.users.create(email, await this.passwordHasher.hash(password));
    return { user, ...(await this.issue(user)) };
  }

  async login(email: string, password: string): Promise<AuthResult> {
    const found = await this.users.findCredentials(email);
    // With no account, verify() checks a dummy hash: an unknown email costs the same time
    // as a wrong password, so timing doesn't reveal which emails are registered.
    const valid = await this.passwordHasher.verify(password, found?.passwordHash);
    if (!valid || !found) throw new UnauthorizedException('Invalid email or password');

    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      await this.users.updatePasswordHash(found.user.id, await this.passwordHasher.hash(password));
    }
    return { user: found.user, ...(await this.issue(found.user)) };
  }

  /** Spends a refresh token and returns its successor. A reused token revokes its whole family. */
  refresh(refreshToken: string): Promise<TokenPair> {
    return this.tokens.refresh(refreshToken);
  }

  /** Signs out one device. Answers the same for unknown tokens, so nothing is revealed. */
  async logout(refreshToken: string): Promise<void> {
    await this.tokens.revoke(refreshToken);
  }

  /** Signs out every device. Access tokens already issued live until they expire (keep the TTL short). */
  logoutEverywhere(userId: string): Promise<void> {
    return this.tokens.revokeAll(userId);
  }

  private async issue(user: User): Promise<TokenPair> {
    return (await this.tokens.issue(user.id, { method: 'password' })) as TokenPair;
  }
}
