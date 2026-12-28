import { z } from 'zod';
import { LEGAL_VERSIONS } from '../legal/versions.js';

/** Sign-up and reset only check length for now; stricter rules come later. */
const MIN_PASSWORD_LENGTH = 8;

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** Strength rules apply at sign-up only, so passwords set under older rules still sign in. */
export const registerSchema = z.object({
  email,
  /** Checked against the name rules in the service, which answers with a message fit to show. */
  name: z.string().max(200),
  password: z.string().min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`).max(128),
  // The versions the person was shown and agreed to. An older or missing one is refused.
  termsVersion: z.literal(LEGAL_VERSIONS.terms, 'Accept the current Terms of Service'),
  privacyVersion: z.literal(LEGAL_VERSIONS.privacy, 'Accept the current Privacy Policy'),
});
export type RegisterBody = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(128),
});
export type LoginBody = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({
  refreshToken: z.string().min(1).max(512),
});
export type RefreshBody = z.infer<typeof refreshSchema>;

export const forgotPasswordSchema = z.object({ email });
export type ForgotPasswordBody = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(1).max(512),
  password: z.string().min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`).max(128),
});
export type ResetPasswordBody = z.infer<typeof resetPasswordSchema>;

export const verifyEmailSchema = z.object({ token: z.string().min(1).max(512) });
export type VerifyEmailBody = z.infer<typeof verifyEmailSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(MIN_PASSWORD_LENGTH, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`).max(128),
});
export type ChangePasswordBody = z.infer<typeof changePasswordSchema>;

/** Deleting an account asks for the password again, so a stolen session alone cannot do it. */
export const deleteAccountSchema = z.object({ password: z.string().min(1).max(128) });
export type DeleteAccountBody = z.infer<typeof deleteAccountSchema>;
