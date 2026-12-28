"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Nav({ waiting }: { waiting: { chats: number; feedback: number; contacts: number } }) {
  const pathname = usePathname();
  const items: [string, string, number?][] = [
    ["/", "Overview"],
    ["/users", "Users"],
    ["/support", "Support chat", waiting.chats],
    ["/feedback", "Feedback", waiting.feedback],
    ["/contacts", "Contact form", waiting.contacts],
    ["/survey", "Survey"],
    ["/system", "System"],
    ["/activity", "Activity"],
  ];
  return (
    <nav className="nav" aria-label="Main">
      {items.map(([href, label, count]) => (
        <Link key={href} href={href} aria-current={(href === "/" ? pathname === "/" : pathname.startsWith(href)) ? "page" : undefined}>
          {label}
          {count ? <span className="badge" aria-label={`${count} waiting`}>{count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
