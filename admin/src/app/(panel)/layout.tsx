import Image from "next/image";
import Link from "next/link";
import { signOut } from "@/app/actions";
import { MobileNav } from "@/components/MobileNav";
import { Icon } from "@/components/icons";
import { Nav, type NavGroup, type NavItem } from "@/components/Nav";
import { can, requireAdmin } from "@/lib/api";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const { waiting } = admin; // arrives with the sign-in check: one call for both
  // Only what this person may open is shown. (The backend refuses the rest anyway; this just keeps the menu honest.)
  const all: (NavItem & { needs?: string; superOnly?: boolean; group?: string })[] = [
    { href: "/", label: "Overview" },
    { href: "/users", label: "Users", needs: "users:read", group: "People" },
    { href: "/support", label: "Support chat", count: waiting.chats, needs: "support:read", group: "Inbox" },
    { href: "/feedback", label: "Feedback", count: waiting.feedback, needs: "feedback:read", group: "Inbox" },
    { href: "/contacts", label: "Contact form", count: waiting.contacts, needs: "contacts:read", group: "Inbox" },
    { href: "/survey", label: "Survey", needs: "survey:read", group: "Insights" },
    { href: "/system", label: "System", needs: "system:read", group: "Insights" },
    { href: "/activity", label: "Activity", needs: "audit:read", group: "Insights" },
    { href: "/team", label: "Team", superOnly: true, group: "Admin" },
    { href: "/roles", label: "Roles", superOnly: true, group: "Admin" },
  ];
  const items = all.filter((item) => (item.superOnly ? admin.isSuper : !item.needs || can(admin, item.needs)));
  const nav = items.map(({ href, label, count }) => ({ href, label, count }));
  // The menu in sections, in the order above; a section with nothing this person may open is left out.
  const groups: NavGroup[] = [];
  for (const { group, href, label, count } of items) {
    const found = groups.find((g) => g.title === group);
    if (found) found.items.push({ href, label, count });
    else groups.push({ title: group, items: [{ href, label, count }] });
  }
  const roleLabel = admin.isSuper ? "Super admin" : (admin.roleName ?? "Admin");
  return (
    <div className="shell">
      <header className="topbar">
        <Link href="/" className="brand">
          <Image src="/vireo-mark.png" alt="" width={26} height={23} />
          Vireo admin
        </Link>
      </header>
      <aside className="sidebar">
        <Link href="/" className="brand">
          <Image src="/vireo-mark.png" alt="" width={26} height={23} />
          Vireo admin
        </Link>
        <Nav groups={groups} />
        <div className="account">
          <div className="who">
            <span className="avatar" aria-hidden="true">{admin.name.trim().charAt(0).toUpperCase() || "?"}</span>
            <div>
              <p className="name">{admin.name}</p>
              <p className="role">{roleLabel}</p>
            </div>
          </div>
          <div className="actions">
            <Link href="/account" className="button quiet small">
              <Icon name="/account" />
              Password
            </Link>
            <form action={signOut}>
              <button className="button quiet small" type="submit">
                <Icon name="signout" />
                Sign out
              </button>
            </form>
          </div>
        </div>
      </aside>
      <main className="main">{children}</main>
      <MobileNav items={nav} name={admin.name} roleLabel={roleLabel} />
    </div>
  );
}
