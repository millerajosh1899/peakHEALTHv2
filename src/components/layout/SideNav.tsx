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
 * §6: the collapsible left rail, used at >=768px when the user has not picked
 * an orientation. Collapse state is ephemeral UI state, so it lives in
 * localStorage rather than the database.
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
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-hairline bg-card md:flex",
        collapsed ? "w-16" : "w-60",
      )}
    >
      <Link
        href="/"
        aria-label="PeakHealth — go to dashboard"
        className="flex items-center gap-2 px-3 py-4"
      >
        <Logo showWordmark={!collapsed} />
      </Link>

      <ul className="flex flex-1 flex-col gap-1 px-2">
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
                  "flex min-h-12 items-center gap-3 rounded-card px-3 text-sm font-medium active:bg-raised",
                  active
                    ? "border-l-2 border-l-accent bg-accent-soft text-accent shadow-[0_0_14px_var(--accent-glow)]"
                    : "border-l-2 border-l-transparent text-muted hover:bg-raised hover:text-fg",
                )}
              >
                <Icon aria-hidden className="h-5 w-5 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-col gap-2 p-2">
        <ActiveWorkoutPill className={collapsed ? "justify-center px-0" : "justify-center"} />
        <Button
          variant="ghost"
          size="sm"
          onClick={toggle}
          aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
        >
          {collapsed ? (
            <PanelLeftOpen aria-hidden className="h-5 w-5" />
          ) : (
            <>
              <PanelLeftClose aria-hidden className="h-5 w-5" />
              <span>Collapse</span>
            </>
          )}
        </Button>

        {/* §2: the user's avatar and username, pinned at the bottom. */}
        <div className="flex items-center gap-2 border-t border-hairline px-1 pt-3">
          <Avatar src={profile?.avatar_url ?? null} name={profile?.username ?? ""} />
          {!collapsed && (
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {profile?.username || "PeakHealth"}
            </span>
          )}
        </div>
      </div>
    </nav>
  );
}
