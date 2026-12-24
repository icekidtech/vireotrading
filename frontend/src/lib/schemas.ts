import { z } from "zod";

/** Only the length is checked for now; stricter rules come later. Keep in step with the backend. */
export const MIN_PASSWORD_LENGTH = 8;

// Same limits as the backend; the backend re-checks everything, this only gives faster feedback.
const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address"));

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password").max(128),
});

export const registerSchema = z
  .object({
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
  fieldErrors?: Partial<Record<"email" | "password" | "confirmPassword" | "acceptTerms", string>>;
  /** A friendly confirmation (for example "we sent you an email"). */
  message?: string;
  /** The task finished (for example the email was confirmed). */
  done?: boolean;
  /** Echoed back so the box stays ticked after another field's error. */
  accepted?: boolean;
  /** Echoed back so the field keeps its value after an error. The password is never echoed. */
  email?: string;
}
