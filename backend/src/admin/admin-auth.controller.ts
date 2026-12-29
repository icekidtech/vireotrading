import { Body, Controller, HttpCode, Patch, Post, UseGuards } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { AdminAuthService } from './admin-auth.service.js';
import { AnyAdmin, CurrentAdmin } from './admin-access.js';
import type { AdminContext } from './admin-context.js';
import { AdminGuard } from './admin.guard.js';
import { acceptInviteSchema, adminLoginSchema, changeAdminPasswordSchema, forgotAdminPasswordSchema, updateProfileSchema, type ForgotAdminPasswordBody, type UpdateProfileBody, type AcceptInviteBody, type AdminLoginBody, type ChangeAdminPasswordBody } from './admin.schemas.js';

/**
 * Admin sign-in. Separate from the product's sign-in on purpose: other accounts, other sessions, other tokens. Marked public only
 * because the product's guard has nothing to say about admins; the routes that need an admin use the admin guard themselves.
 */
@Public()
@Controller('admin/auth')
export class AdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}

  @Post('login')
  @HttpCode(200)
  login(@Body({ schema: adminLoginSchema }) body: AdminLoginBody) {
    return this.auth.login(body.email, body.password);
  }

  @Post('accept-invite')
  @HttpCode(204)
  acceptInvite(@Body({ schema: acceptInviteSchema }) body: AcceptInviteBody) {
    return this.auth.acceptInvite(body.token, body.password);
  }

  /** Always 204, whether or not the email belongs to an admin. */
  @Post('forgot-password')
  @HttpCode(204)
  forgotPassword(@Body({ schema: forgotAdminPasswordSchema }) body: ForgotAdminPasswordBody) {
    this.auth.requestPasswordReset(body.email);
  }

  @Post('reset-password')
  @HttpCode(204)
  resetPassword(@Body({ schema: acceptInviteSchema }) body: AcceptInviteBody) {
    return this.auth.acceptInvite(body.token, body.password);
  }

  @UseGuards(AdminGuard)
  @AnyAdmin()
  @Post('logout')
  @HttpCode(204)
  logout(@CurrentAdmin() admin: AdminContext) {
    return this.auth.logout(admin);
  }

  @UseGuards(AdminGuard)
  @AnyAdmin()
  @Patch('profile')
  @HttpCode(204)
  updateProfile(@CurrentAdmin() admin: AdminContext, @Body({ schema: updateProfileSchema }) body: UpdateProfileBody) {
    return this.auth.updateProfile(admin, body.name);
  }

  @UseGuards(AdminGuard)
  @AnyAdmin()
  @Post('sign-out-others')
  @HttpCode(204)
  signOutOthers(@CurrentAdmin() admin: AdminContext) {
    return this.auth.signOutOthers(admin);
  }

  @UseGuards(AdminGuard)
  @AnyAdmin()
  @Post('change-password')
  @HttpCode(204)
  changePassword(@CurrentAdmin() admin: AdminContext, @Body({ schema: changeAdminPasswordSchema }) body: ChangeAdminPasswordBody) {
    return this.auth.changePassword(admin, body.currentPassword, body.newPassword);
  }
}
