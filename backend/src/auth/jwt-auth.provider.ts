import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, JwtBearerProvider, type JwtClaims } from '@nestjs/authentication';
import { UsersRepository, type User } from '../users/users.repository.js';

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
    return user?.suspended ? null : user;
  }
}
