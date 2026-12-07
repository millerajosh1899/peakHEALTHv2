import {
  BarChart3,
  History,
  LayoutDashboard,
  Settings,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown only once this device is signed in to a home server (§13). */
  requiresServer?: boolean;
}

/**
 * §6: the nav shows Dashboard, History, Analytics and Settings. Coach and a
 * Live Workout shortcut appear in addition when they have somewhere to go.
 *
 * Live Workout appears whenever a workout is active or paused. Coach appears
 * only while this device is signed in to a home server: every answer comes from
 * `POST /api/v1/coach` (§13), so without a connection the tab could only ever
 * show its "not connected" state.
 *
 * Coach takes the middle slot when it is shown, which centres it in the
 * five-item bottom bar; Settings stays last (§7.9 puts Settings at the end of
 * the rail).
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/history/", label: "History", icon: History },
  { href: "/coach/", label: "Coach", icon: Sparkles, requiresServer: true },
  { href: "/analytics/", label: "Analytics", icon: BarChart3 },
  { href: "/settings/", label: "Settings", icon: Settings },
];

/**
 * The items to render, leaving out the server-backed ones unless `signedIn`.
 *
 * While the answer is still unknown the caller passes `false`, so prerendering
 * and the first client frame agree and Coach is never offered before the
 * connection is confirmed.
 */
export function visibleNavItems(signedIn: boolean): NavItem[] {
  return NAV_ITEMS.filter((item) => signedIn || !item.requiresServer);
}

/**
 * True when `href` is the current route.
 *
 * The build is a static export with `trailingSlash: true`, so paths arrive with
 * a trailing slash and the dashboard arrives as `/`.
 */
export function isActiveRoute(pathname: string, href: string): boolean {
  const normalized = pathname.endsWith("/") ? pathname : `${pathname}/`;
  return normalized === href;
}
