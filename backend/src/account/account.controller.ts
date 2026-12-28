import { BadRequestException, Body, Controller, NotFoundException, Patch } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { UsersRepository, type User } from '../users/users.repository.js';
import { checkName } from '../users/names.js';
import { preferencesSchema, profileSchema, type PreferencesBody, type ProfileBody } from './account.schemas.js';

/** The signed-in user's own settings. Everything is scoped to the caller: there is no user id to pass. */
@Controller('account')
export class AccountController {
  constructor(private readonly users: UsersRepository) {}

  /** Changes the person's own name. The name rules decide what is allowed, and say so in words fit to show. */
  @Patch('profile')
  async updateProfile(@CurrentUser() user: User, @Body({ schema: profileSchema }) body: ProfileBody) {
    const checked = checkName(body.name);
    if (!checked.ok) throw new BadRequestException({ message: checked.message, field: 'name' });
    const updated = await this.users.updateName(user.id, checked.name);
    if (!updated) throw new NotFoundException();
    return updated;
  }

  @Patch('preferences')
  async updatePreferences(@CurrentUser() user: User, @Body({ schema: preferencesSchema }) body: PreferencesBody) {
    const updated = await this.users.updatePreferences(user.id, body);
    if (!updated) throw new NotFoundException();
    return updated;
  }
}
