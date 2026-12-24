"use client";

import { NAV_COOKIE } from "@/lib/nav-cookie";
import styles from "./SidebarToggle.module.css";


/** Collapses the side menu to its icons (and back), to give the page more room. The choice is remembered in a cookie so the server draws the page the same way next time. */
export function SidebarToggle({ collapsed }: { collapsed: boolean }) {
  function toggle(event: React.MouseEvent<HTMLButtonElement>) {
    const shell = event.currentTarget.closest<HTMLElement>("[data-shell]");
    if (!shell) return;
    const next = shell.dataset.collapsed !== "true";
    shell.dataset.collapsed = String(next);
    event.currentTarget.setAttribute("aria-expanded", String(!next));
    event.currentTarget.title = next ? "Show menu" : "Hide menu";
    // Not sensitive: it only says whether the menu is narrow.
    document.cookie = `${NAV_COOKIE}=${next ? "collapsed" : "open"}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    window.dispatchEvent(new Event("resize")); // the chart fits itself to the new width
  }

  return (
    <button type="button" className={styles.toggle} aria-expanded={!collapsed} aria-label="Collapse the menu" title={collapsed ? "Show menu" : "Hide menu"} onClick={toggle}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M9 4v16" />
      </svg>
    </button>
  );
}
