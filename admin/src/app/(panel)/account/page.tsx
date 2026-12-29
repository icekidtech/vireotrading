import { redirect } from "next/navigation";

// The password form moved into Settings. Old links and bookmarks land there.
export default function AccountPage() {
  redirect("/settings");
}
