"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";

export interface NavItem {
  href: string;
  label: string;
  count?: number;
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
          {group.items.map(({ href, label, count }) => (
            <Link key={href} href={href} aria-current={(href === "/" ? pathname === "/" : pathname.startsWith(href)) ? "page" : undefined}>
              <Icon name={href} />
              <span className="nav-label">{label}</span>
              {count ? <span className="badge" aria-label={`${count} waiting`}>{count}</span> : null}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
