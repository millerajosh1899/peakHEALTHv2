"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useProfile } from "@/features/profile";
import { ActiveWorkoutPill } from "./ActiveWorkoutPill";
import { isActiveRoute, visibleNavItems } from "./nav-items";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { useCoachEnabled } from "@/features/appearance/coachSwitch";
import { cn } from "@/lib/cn";
import { useLocalStorageFlag } from "@/lib/use-local-storage-flag";

const COLLAPSED_KEY = "peakhealth.navCollapsed";

/**
 * §6: the collapsible left rail, used at >=768px when the user has not picked an
 * orientation. Collapse state is ephemeral UI state, so it lives in
 * localStorage rather than the database.
 *
 * v5: rows are 36 tall with a 2px gap, and the active row is a surface step with
 * a 2px accent tick in the gutter — the same tick that marks a logged set.
 */
export function SideNav() {
  const pathname = usePathname();
  const profile = useProfile();
  const [collapsed, setCollapsed] = useLocalStorageFlag(COLLAPSED_KEY);
  const coachEnabled = useCoachEnabled();
  const items = visibleNavItems(coachEnabled);

  const toggle = () => setCollapsed(!collapsed);

  return (
    <nav
      aria-label="Main"
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-hairline bg-bg md:flex",
        collapsed ? "w-16" : "w-64",
      )}
    >
      <Link
        href="/"
        aria-label="PeakHealth — go to dashboard"
        className="flex items-center gap-2 px-4 py-5"
      >
        <Logo showWordmark={!collapsed} />
      </Link>

      <ul className="flex flex-1 flex-col gap-0.5 px-2">
        {items.map((item) => {
          const active = isActiveRoute(pathname, item.href);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                title={collapsed ? item.label : undefined}
                className={cn(
                  "relative flex h-9 items-center gap-2.5 rounded-control pl-3 pr-2 text-sm transition-colors duration-[120ms] ease-out-soft",
                  active
                    ? "bg-raised font-medium text-fg"
                    : "text-muted hover:bg-raised hover:text-fg",
                  collapsed && "justify-center pl-0 pr-0",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "absolute inset-y-1.5 left-0 w-0.5 rounded-full",
                    active ? "bg-accent" : "bg-transparent",
                  )}
                />
                <Icon aria-hidden className="h-[18px] w-[18px] shrink-0" strokeWidth={1.5} />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col gap-2 border-t border-hairline p-2">
        <ActiveWorkoutPill className={collapsed ? "justify-center px-0" : "justify-center"} />
        <Button
          variant="ghost"
          size="sm"
          onClick={toggle}
          aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
        >
          {collapsed ? (
            <PanelLeftOpen aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.5} />
          ) : (
            <>
              <PanelLeftClose aria-hidden className="h-[18px] w-[18px]" strokeWidth={1.5} />
              <span>Collapse</span>
            </>
          )}
        </Button>

        {/* §2: the user's avatar and username, pinned at the bottom. */}
        <div className="flex items-center gap-2 px-1 pt-1">
          <Avatar src={profile?.avatar_url ?? null} name={profile?.username ?? ""} />
          {!collapsed && (
            <span className="min-w-0 flex-1 truncate text-[13px] text-muted">
              {profile?.username || "PeakHealth"}
            </span>
          )}
        </div>
      </div>
    </nav>
  );
}
