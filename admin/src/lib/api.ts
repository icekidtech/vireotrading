import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { backendFetch, firstForwardedIp, type BackendResponse } from "./backend";
import { ACCESS_COOKIE } from "./session";
import type { Admin } from "./types";

export async function clientIp() {
  return firstForwardedIp((await headers()).get("x-forwarded-for"));
}

/** A call as the signed-in admin. */
export async function call(path: string, request: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown } = {}): Promise<BackendResponse> {
  const accessToken = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!accessToken) return { status: 401, data: null };
  return backendFetch(path, { ...request, accessToken, clientIp: await clientIp() });
}

/** Reads for a page. Signed out or no longer an admin goes to sign-in; anything else wrong is the error page. */
export async function read<T>(path: string): Promise<T> {
  const { status, data } = await call(path);
  if (status === 200) return data as T;
  if (status === 401 || status === 403) redirect("/session-ended");
  if (status === 404 || status === 400) notFound();
  throw new Error(`The API answered ${status}`);
}

/** Every page starts here: the backend is asked each time whether this person is still an admin. */
export const requireAdmin = cache(() => read<Admin>("/admin/me"));
