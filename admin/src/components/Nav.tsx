"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavItem {
  href: string;
  label: string;
  count?: number;
}

export function Nav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      {items.map(({ href, label, count }) => (
        <Link key={href} href={href} aria-current={(href === "/" ? pathname === "/" : pathname.startsWith(href)) ? "page" : undefined}>
          {label}
          {count ? <span className="badge" aria-label={`${count} waiting`}>{count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
