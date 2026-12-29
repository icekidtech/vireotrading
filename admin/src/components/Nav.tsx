"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useBadge } from "./Badges";
import { Icon } from "./icons";

export interface NavItem {
  href: string;
  label: string;
}

export interface NavGroup {
  /** The small heading above the group; the first group has none. */
  title?: string;
  items: NavItem[];
}

/** The desktop menu: sections with a small heading, each link with its icon and, where something is waiting, a count. */
export function Nav({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      {groups.map((group, index) => (
        <div key={group.title ?? index} className="nav-group">
          {group.title ? <p className="nav-title">{group.title}</p> : null}
          {group.items.map((item) => (
            <NavLink key={item.href} item={item} current={item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)} />
          ))}
        </div>
      ))}
    </nav>
  );
}

function NavLink({ item, current }: { item: NavItem; current: boolean }) {
  const count = useBadge(item.href);
  return (
    <Link href={item.href} aria-current={current ? "page" : undefined}>
      <Icon name={item.href} />
      <span className="nav-label">{item.label}</span>
      {count ? <span className="badge" aria-label={`${count} waiting`}>{count}</span> : null}
    </Link>
  );
}
