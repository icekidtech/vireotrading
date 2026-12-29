"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/actions";
import { Icon } from "./icons";
import type { NavItem } from "./Nav";

/** How many sections have a place of their own in the bottom bar; the rest are under "More". */
const IN_BAR = 4;

const isCurrent = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

/** The phone's way around: a bar fixed to the bottom of the screen, where the thumb is, so it never scrolls away. */
export function MobileNav({ items, name, roleLabel }: { items: NavItem[]; name: string; roleLabel: string }) {
  const pathname = usePathname();
  // Open for the page it was opened on: going somewhere else closes it, with no effect needed to do so.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (value: boolean | ((current: boolean) => boolean)) => setOpenOn((current) => ((typeof value === "function" ? value(current === pathname) : value) ? pathname : null));
  const sheet = useRef<HTMLDivElement>(null);
  const bar = items.slice(0, IN_BAR);
  const rest = items.slice(IN_BAR);
  const inMore = rest.some((item) => isCurrent(pathname, item.href)) || pathname.startsWith("/account");
  const waiting = rest.reduce((sum, item) => sum + (item.count ?? 0), 0);

  // Escape closes the sheet too.
  useEffect(() => {
    if (!open) return;
    sheet.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpenOn(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <nav className="tabbar" aria-label="Main">
        {bar.map(({ href, label, count }) => (
          <Link key={href} href={href} className="tab" aria-current={isCurrent(pathname, href) ? "page" : undefined}>
            <span className="icon">
              <Icon name={href} />
              {count ? <span className="badge" aria-label={`${count} waiting`}>{count}</span> : null}
            </span>
            <span>{label.replace(" chat", "").replace(" form", "")}</span>
          </Link>
        ))}
        <button type="button" className="tab" aria-expanded={open} aria-controls="more-sheet" aria-current={inMore ? "page" : undefined} onClick={() => setOpen((value) => !value)}>
          <span className="icon">
            <Icon name="more" />
            {waiting ? <span className="badge" aria-label={`${waiting} waiting`}>{waiting}</span> : null}
          </span>
          <span>More</span>
        </button>
      </nav>
      {open ? (
        <>
          <div className="backdrop" onClick={() => setOpen(false)} />
          <div id="more-sheet" ref={sheet} className="sheet" role="dialog" aria-modal="true" aria-label="More" tabIndex={-1}>
            <ul>
              {rest.map(({ href, label, count }) => (
                <li key={href}>
                  <Link href={href} aria-current={isCurrent(pathname, href) ? "page" : undefined}>
                    <Icon name={href} />
                    <span>{label}</span>
                    {count ? <span className="badge">{count}</span> : null}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/account" aria-current={pathname.startsWith("/account") ? "page" : undefined}>
                  <Icon name="/account" />
                  <span>Your password</span>
                </Link>
              </li>
            </ul>
            <div className="who">
              <p>
                {name}
                <span className="muted"> · {roleLabel}</span>
              </p>
              <form action={signOut}>
                <button className="button quiet" type="submit">Sign out</button>
              </form>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
