import { redirect } from "next/navigation";

// The product has no public page of its own: the marketing site is a separate app.
export default function Home() {
  redirect("/dashboard");
}
