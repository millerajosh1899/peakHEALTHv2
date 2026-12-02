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
}

/**
 * §6: the nav shows Dashboard, History, Analytics, Coach and Settings. A Live
 * Workout shortcut appears in addition whenever a workout is active or paused.
 *
 * Coach sits before Settings, which stays last (§7.9 puts Settings at the end
 * of the rail).
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/history/", label: "History", icon: History },
  { href: "/analytics/", label: "Analytics", icon: BarChart3 },
  { href: "/coach/", label: "Coach", icon: Sparkles },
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
