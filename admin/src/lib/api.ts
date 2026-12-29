import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { backendFetch, firstForwardedIp, type BackendResponse } from "./backend";
import { SESSION_COOKIE } from "./session";
import type { Admin } from "./types";

export async function clientIp() {
  return firstForwardedIp((await headers()).get("x-forwarded-for"));
}

/** A call as the signed-in admin. */
export async function call(path: string, request: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown } = {}): Promise<BackendResponse> {
  const accessToken = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!accessToken) return { status: 401, data: null };
  return backendFetch(path, { ...request, accessToken, clientIp: await clientIp() });
}

/** Reads for a page. Signed out goes to sign-in; not allowed goes to the "no access" page; anything else wrong is the error page. */
export async function read<T>(path: string): Promise<T> {
  const { status, data } = await call(path);
  if (status === 200) return data as T;
  if (status === 401) redirect("/session-ended");
  if (status === 403) redirect("/no-access");
  if (status === 404 || status === 400) notFound();
  throw new Error(`The API answered ${status}`);
}

/** Every page starts here: the backend is asked each time who this is and what they may do. */
export const requireAdmin = cache(() => read<Admin>("/admin/me"));

export const can = (admin: Admin, permission: string) => admin.isSuper || admin.permissions.includes(permission);

/** For a page that needs a permission. The backend refuses the data anyway; this just sends people somewhere sensible. */
export async function requirePermission(permission: string): Promise<Admin> {
  const admin = await requireAdmin();
  if (!can(admin, permission)) redirect("/no-access");
  return admin;
}

export async function requireSuper(): Promise<Admin> {
  const admin = await requireAdmin();
  if (!admin.isSuper) redirect("/no-access");
  return admin;
}
