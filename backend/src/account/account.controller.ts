import { Body, Controller, NotFoundException, Patch } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { UsersRepository, type User } from '../users/users.repository.js';
import { preferencesSchema, type PreferencesBody } from './account.schemas.js';

/** The signed-in user's own settings. Everything is scoped to the caller: there is no user id to pass. */
@Controller('account')
export class AccountController {
  constructor(private readonly users: UsersRepository) {}

  @Patch('preferences')
  async updatePreferences(@CurrentUser() user: User, @Body({ schema: preferencesSchema }) body: PreferencesBody) {
    const updated = await this.users.updateTheme(user.id, body.theme);
    if (!updated) throw new NotFoundException();
    return updated;
  }
}
