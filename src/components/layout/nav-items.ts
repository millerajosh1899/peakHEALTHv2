import {
  BarChart3,
  History,
  LayoutDashboard,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/**
 * §6: the nav shows Dashboard, History, Analytics and Settings. A Live Workout
 * shortcut appears in addition whenever a workout is active or paused.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/history/", label: "History", icon: History },
  { href: "/analytics/", label: "Analytics", icon: BarChart3 },
  { href: "/settings/", label: "Settings", icon: Settings },
];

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
