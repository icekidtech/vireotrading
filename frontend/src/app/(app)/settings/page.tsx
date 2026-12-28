import { redirect } from "next/navigation";

/** The settings address on its own leads to the first page. */
export default function SettingsPage() {
  redirect("/settings/profile");
}
