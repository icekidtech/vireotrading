import { z } from "zod";

// Same limits as the backend; the backend re-checks everything, this only gives faster feedback.
const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address"));

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password").max(128),
});

export const registerSchema = z
  .object({
    email,
    password: z.string().min(10, "Use at least 10 characters").max(128, "Use at most 128 characters"),
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const THEMES = ["teal", "navy"] as const;
export type Theme = (typeof THEMES)[number];
export const themeSchema = z.enum(THEMES);

export interface FormState {
  /** A message about the whole form (wrong password, server problem). */
  error?: string;
  /** Messages for single fields. */
  fieldErrors?: Partial<Record<"email" | "password" | "confirmPassword", string>>;
  /** Echoed back so the field keeps its value after an error. The password is never echoed. */
  email?: string;
}
