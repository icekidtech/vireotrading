import Image from "next/image";
import Link from "next/link";
import { signOut } from "@/app/actions";
import { Nav, type NavItem } from "@/components/Nav";
import { can, read, requireAdmin } from "@/lib/api";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const waiting = await read<{ chats: number; feedback: number; contacts: number }>("/admin/badges");
  // Only what this person may open is shown. (The backend refuses the rest anyway; this just keeps the menu honest.)
  const all: (NavItem & { needs?: string; superOnly?: boolean })[] = [
    { href: "/", label: "Overview" },
    { href: "/users", label: "Users", needs: "users:read" },
    { href: "/support", label: "Support chat", count: waiting.chats, needs: "support:read" },
    { href: "/feedback", label: "Feedback", count: waiting.feedback, needs: "feedback:read" },
    { href: "/contacts", label: "Contact form", count: waiting.contacts, needs: "contacts:read" },
    { href: "/survey", label: "Survey", needs: "survey:read" },
    { href: "/system", label: "System", needs: "system:read" },
    { href: "/activity", label: "Activity", needs: "audit:read" },
    { href: "/team", label: "Team", superOnly: true },
    { href: "/roles", label: "Roles", superOnly: true },
  ];
  const items = all.filter((item) => (item.superOnly ? admin.isSuper : !item.needs || can(admin, item.needs)));
  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <Image src="/vireo-mark.png" alt="" width={26} height={23} />
          Vireo admin
        </Link>
        <Nav items={items.map(({ href, label, count }) => ({ href, label, count }))} />
        <div className="account">
          <p>{admin.name}</p>
          <p className="muted">{admin.isSuper ? "Super admin" : (admin.roleName ?? "Admin")}</p>
          <Link href="/account">Password</Link>
          <form action={signOut}>
            <button className="button quiet" type="submit">Sign out</button>
          </form>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
