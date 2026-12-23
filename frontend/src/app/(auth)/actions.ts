"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { backendFetch } from "@/lib/backend";
import { getClientIp, getCurrentUser } from "@/lib/dal";
import { loginSchema, registerSchema, type FormState } from "@/lib/schemas";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  parseTokenPair,
  sessionCookies,
  type TokenPair,
} from "@/lib/session-cookies";

const GENERIC_ERROR = "Something went wrong. Please try again.";

async function startSession(tokens: TokenPair) {
  const store = await cookies();
  for (const cookie of sessionCookies(tokens)) store.set(cookie.name, cookie.value, cookie.options);
}

async function endSession() {
  const store = await cookies();
  store.delete(ACCESS_COOKIE);
  store.delete(REFRESH_COOKIE);
}

function firstFieldErrors(issues: { path: PropertyKey[]; message: string }[]): FormState["fieldErrors"] {
  const fieldErrors: NonNullable<FormState["fieldErrors"]> = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if ((key === "email" || key === "password" || key === "confirmPassword") && !fieldErrors[key]) {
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
    await startSession(tokens);
    redirect("/dashboard");
  }
  // One message for a wrong password and an unknown email, so the form never reveals which accounts exist.
  if (response.status === 401) return { email, error: "Invalid email or password." };
  if (response.status === 429) return { email, error: "Too many attempts. Wait a few minutes and try again." };
  return { email, error: GENERIC_ERROR };
}

export async function registerAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const email = String(formData.get("email") ?? "");
  const parsed = registerSchema.safeParse({
    email,
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) return { email, fieldErrors: firstFieldErrors(parsed.error.issues) };

  const response = await backendFetch("/auth/register", {
    method: "POST",
    body: { email: parsed.data.email, password: parsed.data.password },
    clientIp: await getClientIp(),
  });

  if (response.status === 201) {
    const tokens = parseTokenPair(response.data);
    if (!tokens) return { email, error: GENERIC_ERROR };
    await startSession(tokens);
    redirect("/dashboard");
  }
  if (response.status === 409) return { email, fieldErrors: { email: "An account with this email already exists." } };
  if (response.status === 429) return { email, error: "Too many attempts. Wait a minute and try again." };
  return { email, error: GENERIC_ERROR };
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
