import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { landingUrl } from "@/lib/home";
import { ACCESS_COOKIE } from "@/lib/session-cookies";

// Where the logo leads. The product has no public page of its own: signed in, home is the dashboard; signed out, it
// is the marketing site, or sign-in when that site's address is not set. (The proxy has already renewed a session.)
export default async function Home() {
  if ((await cookies()).has(ACCESS_COOKIE)) redirect("/dashboard");
  redirect(landingUrl(process.env.LANDING_URL) ?? "/login");
}
