"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./NavLinks.module.css";

const ITEMS = {
  dashboard: {
    href: "/dashboard",
    label: "Dashboard",
    icon: (
      <>
        <rect x="3" y="3" width="7" height="9" rx="1.5" />
        <rect x="14" y="3" width="7" height="5" rx="1.5" />
        <rect x="14" y="12" width="7" height="9" rx="1.5" />
        <rect x="3" y="16" width="7" height="5" rx="1.5" />
      </>
    ),
  },
  chart: {
    href: "/chart",
    label: "Chart",
    icon: (
      <>
        <path d="M6 4v3M6 17v3M12 8v2M12 20v-2M18 3v4M18 15v5" />
        <rect x="4" y="7" width="4" height="10" rx="1" />
        <rect x="10" y="10" width="4" height="8" rx="1" />
        <rect x="16" y="7" width="4" height="8" rx="1" />
      </>
    ),
  },
  playbooks: {
    href: "/playbooks",
    label: "Playbooks",
    icon: (
      <>
        <path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v17H7.5A2.5 2.5 0 0 0 5 21.5z" />
        <path d="M5 4.5v17M9 7h6M9 11h6" />
      </>
    ),
  },
  news: {
    href: "/news",
    label: "News",
    icon: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="2" />
        <path d="M8 9h8M8 13h8M8 17h5" />
      </>
    ),
  },
  support: {
    href: "/support",
    label: "Support",
    icon: <path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l2.1-5.6A8.4 8.4 0 1 1 21 11.5z" />,
  },
  settings: {
    href: "/settings",
    label: "Settings",
    icon: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
      </>
    ),
  },
} as const;

export type NavKey = keyof typeof ITEMS;

/** Links to the app's pages, with the current page marked. Used in the sidebar and the mobile bottom bar. */
export function NavLinks({ items, variant }: { items: NavKey[]; variant: "sidebar" | "bottom" }) {
  const pathname = usePathname();

  return (
    <>
      {items.map((key) => {
        const item = ITEMS[key];
        const current = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={key}
            href={item.href}
            className={variant === "bottom" ? styles.bottomItem : styles.sidebarItem}
            aria-current={current ? "page" : undefined}
            title={item.label}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {item.icon}
            </svg>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </>
  );
}
