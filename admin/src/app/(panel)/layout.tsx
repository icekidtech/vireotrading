import Image from "next/image";
import Link from "next/link";
import { signOut } from "@/app/actions";
import { BadgesProvider } from "@/components/Badges";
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
    { href: "/support", label: "Support chat", needs: "support:read", group: "Inbox" },
    { href: "/feedback", label: "Feedback", needs: "feedback:read", group: "Inbox" },
    { href: "/contacts", label: "Contact form", needs: "contacts:read", group: "Inbox" },
    { href: "/survey", label: "Survey", needs: "survey:read", group: "Insights" },
    { href: "/system", label: "System", needs: "system:read", group: "Insights" },
    { href: "/activity", label: "Activity", needs: "audit:read", group: "Insights" },
    { href: "/team", label: "Team", superOnly: true, group: "Admin" },
    { href: "/roles", label: "Roles", superOnly: true, group: "Admin" },
    { href: "/settings", label: "Settings", group: "Admin" },
  ];
  const items = all.filter((item) => (item.superOnly ? admin.isSuper : !item.needs || can(admin, item.needs)));
  const nav = items.map(({ href, label }) => ({ href, label }));
  // The menu in sections, in the order above; a section with nothing this person may open is left out.
  const groups: NavGroup[] = [];
  for (const { group, href, label } of items) {
    const found = groups.find((g) => g.title === group);
    if (found) found.items.push({ href, label });
    else groups.push({ title: group, items: [{ href, label }] });
  }
  const roleLabel = admin.isSuper ? "Super admin" : (admin.roleName ?? "Admin");
  // Numbers for the menu: from the server now, and refreshed by the page itself while it is open. The key restarts it when they change.
  const badges = { "/support": waiting.chats, "/feedback": waiting.feedback, "/contacts": waiting.contacts };
  return (
    <BadgesProvider key={JSON.stringify(badges)} initial={badges}>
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
            <form action={signOut}>
              <button className="button quiet" type="submit">
                <Icon name="signout" />
                Sign out
              </button>
            </form>
          </div>
        </aside>
        <main className="main">{children}</main>
        <MobileNav items={nav} name={admin.name} roleLabel={roleLabel} />
      </div>
    </BadgesProvider>
  );
}
