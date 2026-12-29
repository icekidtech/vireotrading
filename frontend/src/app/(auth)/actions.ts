"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { backendFetch } from "@/lib/backend";
import { getClientIp, getCurrentUser } from "@/lib/dal";
import { LEGAL_VERSIONS } from "@/lib/legal";
import {
  forgotPasswordSchema,
  loginSchema,
  themeSchema,
  registerSchema,
  resetPasswordSchema,
  tokenSchema,
  type FormState,
} from "@/lib/schemas";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  THEME_COOKIE,
  clearedSessionCookies,
  parseTokenPair,
  sessionCookies,
  themeCookieOptions,
  type TokenPair,
} from "@/lib/session-cookies";

const GENERIC_ERROR = "Something went wrong. Please try again.";

async function startSession(tokens: TokenPair, backendBody: unknown) {
  const store = await cookies();
  for (const cookie of sessionCookies(tokens)) store.set(cookie.name, cookie.value, cookie.options);

  // The theme lives on the account: signing in on a new device brings it along.
  const theme = themeSchema.safeParse((backendBody as { user?: { theme?: unknown } } | null)?.user?.theme);
  if (theme.success) store.set(THEME_COOKIE, theme.data, themeCookieOptions());
}

async function endSession() {
  const store = await cookies();
  for (const cookie of clearedSessionCookies()) store.set(cookie.name, cookie.value, cookie.options);
}

function firstFieldErrors(issues: { path: PropertyKey[]; message: string }[]): FormState["fieldErrors"] {
  const fieldErrors: NonNullable<FormState["fieldErrors"]> = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if ((key === "name" || key === "email" || key === "password" || key === "confirmPassword" || key === "acceptTerms") && !fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

export async function loginAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "");
  const parsed = loginSchema.safeParse({ email, password: formData.get("password") });
  if (!parsed.success) return { email, fieldErrors: firstFieldErrors(parsed.error.issues) };

  const response = await backendFetch("/auth/login", {
    method: "POST",
    body: parsed.data,
    clientIp: await getClientIp(),
  });

  if (response.status === 200) {
    const tokens = parseTokenPair(response.data);
    if (!tokens) return { email, error: GENERIC_ERROR };
    await startSession(tokens, response.data);
    redirect("/dashboard");
  }
  // One message for a wrong password and an unknown email, so the form never reveals which accounts exist.
  if (response.status === 401) return { email, error: "Invalid email or password." };
  if (response.status === 403) return { email, error: "This account is suspended. Contact support." };
  if (response.status === 429) return { email, error: "Too many attempts. Wait a few minutes and try again." };
  return { email, error: GENERIC_ERROR };
}

export async function registerAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "");
  const name = String(formData.get("name") ?? "");
  const parsed = registerSchema.safeParse({
    name,
    email,
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    acceptTerms: formData.get("acceptTerms"),
  });
  const accepted = formData.get("acceptTerms") === "on";
  if (!parsed.success) return { name, email, accepted, fieldErrors: firstFieldErrors(parsed.error.issues) };

  const response = await backendFetch("/auth/register", {
    method: "POST",
    body: {
      name: parsed.data.name,
      email: parsed.data.email,
      password: parsed.data.password,
      termsVersion: LEGAL_VERSIONS.terms,
      privacyVersion: LEGAL_VERSIONS.privacy,
    },
    clientIp: await getClientIp(),
  });

  if (response.status === 201) {
    const tokens = parseTokenPair(response.data);
    if (!tokens) return { name, email, accepted, error: GENERIC_ERROR };
    await startSession(tokens, response.data);
    redirect("/dashboard");
  }
  if (response.status === 409) return { name, email, accepted, fieldErrors: { email: "An account with this email already exists." } };
  if (response.status === 429) return { name, email, accepted, error: "Too many attempts. Wait a minute and try again." };
  // A name the rules do not allow: the backend says why in words made for this, so they are shown beside the field.
  if (response.status === 400) {
    const problem = response.data as { field?: unknown; message?: unknown } | null;
    if (problem?.field === "name" && typeof problem.message === "string") return { name, email, accepted, fieldErrors: { name: problem.message } };
  }
  return { name, email, accepted, error: GENERIC_ERROR };
}

export async function logoutAction(): Promise<void> {
  const store = await cookies();
  const refreshToken = store.get(REFRESH_COOKIE)?.value;
  // Revoke on the backend first, so a copied refresh token stops working; clear the cookies either way.
  if (refreshToken) {
    await backendFetch("/auth/logout", {
      method: "POST",
      body: { refreshToken },
      clientIp: await getClientIp(),
    });
  }
  await endSession();
  redirect("/login");
}

export async function logoutEverywhereAction(): Promise<void> {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  const user = await getCurrentUser();
  if (user && accessToken) {
    await backendFetch("/auth/logout-all", { method: "POST", accessToken, clientIp: await getClientIp() });
  }
  await endSession();
  redirect("/login");
}

const EMAIL_UNAVAILABLE = "Email isn't available right now. Please try again later.";
const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";
const BAD_LINK = "This link is invalid or has expired. Request a new one.";

export async function forgotPasswordAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "");
  const parsed = forgotPasswordSchema.safeParse({ email });
  if (!parsed.success) return { email, fieldErrors: firstFieldErrors(parsed.error.issues) };

  const response = await backendFetch("/auth/forgot-password", {
    method: "POST",
    body: parsed.data,
    clientIp: await getClientIp(),
  });

  // The same answer whether or not the address has an account, so the form reveals nothing.
  if (response.status === 202) {
    return { done: true, message: "If an account exists for that email, a reset link is on its way. Check your inbox." };
  }
  if (response.status === 503) return { email, error: EMAIL_UNAVAILABLE };
  if (response.status === 429) return { email, error: TOO_MANY };
  return { email, error: GENERIC_ERROR };
}

export async function resetPasswordAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = resetPasswordSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    const fieldErrors = firstFieldErrors(parsed.error.issues);
    // A missing token is not a field the person can fix.
    return fieldErrors && Object.keys(fieldErrors).length > 0 ? { fieldErrors } : { error: BAD_LINK };
  }

  const response = await backendFetch("/auth/reset-password", {
    method: "POST",
    body: { token: parsed.data.token, password: parsed.data.password },
    clientIp: await getClientIp(),
  });

  if (response.status === 204) {
    await endSession();
    redirect("/login?reset=1");
  }
  if (response.status === 400) return { error: BAD_LINK };
  if (response.status === 429) return { error: TOO_MANY };
  return { error: GENERIC_ERROR };
}

export async function verifyEmailAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = tokenSchema.safeParse({ token: formData.get("token") });
  if (!parsed.success) return { error: BAD_LINK };

  const response = await backendFetch("/auth/verify-email", {
    method: "POST",
    body: parsed.data,
    clientIp: await getClientIp(),
  });

  if (response.status === 200) return { done: true, message: "Your email is confirmed." };
  if (response.status === 400) return { error: BAD_LINK };
  if (response.status === 429) return { error: TOO_MANY };
  return { error: GENERIC_ERROR };
}

export async function resendVerificationAction(): Promise<FormState> {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) redirect("/session/expired");

  const response = await backendFetch("/auth/resend-verification", {
    method: "POST",
    accessToken,
    clientIp: await getClientIp(),
  });

  if (response.status === 202) return { done: true, message: "We sent you a new confirmation link. Check your inbox." };
  if (response.status === 409) return { done: true, message: "Your email is already confirmed." };
  if (response.status === 401) redirect("/session/expired");
  if (response.status === 503) return { error: EMAIL_UNAVAILABLE };
  // The backend says how long to wait ("Try again in 20 minutes"), so show its message.
  if (response.status === 429) return { error: backendMessage(response.data) ?? TOO_MANY };
  return { error: GENERIC_ERROR };
}

/** The plain-language message the backend sent with an error, if any. */
function backendMessage(data: unknown): string | undefined {
  const message = (data as { message?: unknown } | null)?.message;
  return typeof message === "string" && message.length > 0 && message.length < 300 ? message : undefined;
}

/** Closes the "confirm your email" bar for good. It is saved on the account. */
export async function dismissVerifyBannerAction(): Promise<boolean> {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return false;

  const response = await backendFetch("/account/preferences", {
    method: "PATCH",
    body: { verifyBannerDismissed: true },
    accessToken,
    clientIp: await getClientIp(),
  });
  if (response.status !== 200) return false;

  revalidatePath("/", "layout");
  return true;
}
