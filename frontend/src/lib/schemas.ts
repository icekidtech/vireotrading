import { z } from "zod";

/** Only the length is checked for now; stricter rules come later. Keep in step with the backend. */
export const MIN_PASSWORD_LENGTH = 8;

// Same limits as the backend; the backend re-checks everything, this only gives faster feedback.
const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address"));

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password").max(128),
});

export const NAME_MAX_LENGTH = 60;
export const NAME_MIN_LETTERS = 2;

/**
 * A full name: one name or several. This gives quick feedback on the characters and length; the backend decides the rest
 * (names that cannot be used) and says so in words fit to show.
 */
export const fullName = z
  .string()
  .trim()
  .min(1, "Enter your name")
  .max(NAME_MAX_LENGTH, `Use at most ${NAME_MAX_LENGTH} characters`)
  .regex(/^[\p{L}\p{M} .'’-]+$/u, "Use letters, spaces, hyphens and apostrophes only.")
  .refine((value) => (value.match(/\p{L}/gu) ?? []).length >= NAME_MIN_LETTERS, `Use at least ${NAME_MIN_LETTERS} letters.`);

export const profileSchema = z.object({ name: fullName });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password").max(128),
    newPassword: z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`).max(128, "Use at most 128 characters"),
    confirmNewPassword: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmNewPassword, { path: ["confirmNewPassword"], message: "Passwords do not match" })
  .refine((value) => value.newPassword !== value.currentPassword, { path: ["newPassword"], message: "Choose a password that is different from the current one." });

export const deleteAccountSchema = z.object({
  password: z.string().min(1, "Enter your password").max(128),
  confirm: z.literal("on", "Tick the box to confirm"),
});

export const registerSchema = z
  .object({
    name: fullName,
    email,
    password: z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`).max(128, "Use at most 128 characters"),
    confirmPassword: z.string(),
    // A ticked checkbox posts "on"; an unticked one posts nothing.
    acceptTerms: z.literal("on", "Tick the box to accept the Terms of Service and Privacy Policy"),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1).max(512),
    password: z.string().min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters`).max(128, "Use at most 128 characters"),
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const tokenSchema = z.object({ token: z.string().min(1).max(512) });

export const THEMES = ["teal", "navy", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export const themeSchema = z.enum(THEMES);

export interface FormState {
  /** A message about the whole form (wrong password, server problem). */
  error?: string;
  /** Messages for single fields. */
  fieldErrors?: Partial<Record<"name" | "email" | "password" | "confirmPassword" | "acceptTerms" | "currentPassword" | "newPassword" | "confirmNewPassword" | "confirm", string>>;
  /** A friendly confirmation (for example "we sent you an email"). */
  message?: string;
  /** The task finished (for example the email was confirmed). */
  done?: boolean;
  /** Echoed back so the box stays ticked after another field's error. */
  accepted?: boolean;
  /** Echoed back so the field keeps its value after an error. The password is never echoed. */
  email?: string;
  name?: string;
}
