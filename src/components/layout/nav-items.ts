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
  /** Shown only while the user has Coach and Planner switched on (§7.9). */
  needsCoach?: boolean;
}

/**
 * §6: the nav shows Dashboard, History, Coach, Analytics and Settings.
 *
 * Coach and Planner are always available. Without a server the Coach screen
 * still opens and says it is not connected, which tells the athlete more than a
 * missing tab does. To hide it, the user turns the switch off in
 * Settings -> Appearance; that is the only control.
 *
 * Coach takes the middle slot, which centres it in the five-item bottom bar;
 * Settings stays last (§7.9 puts Settings at the end of the rail).
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/history/", label: "History", icon: History },
  { href: "/coach/", label: "Coach", icon: Sparkles, needsCoach: true },
  { href: "/analytics/", label: "Analytics", icon: BarChart3 },
  { href: "/settings/", label: "Settings", icon: Settings },
];

/** The items to render, leaving Coach out while the user has it switched off. */
export function visibleNavItems(coachEnabled: boolean): NavItem[] {
  return NAV_ITEMS.filter((item) => coachEnabled || !item.needsCoach);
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
