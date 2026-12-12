"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ActiveWorkoutPill } from "./ActiveWorkoutPill";
import { isActiveRoute, visibleNavItems } from "./nav-items";
import { cn } from "@/lib/cn";
import { useCoachEnabled } from "@/features/appearance/coachSwitch";

/**
 * §6: the fixed bottom bar, which is the mobile default.
 *
 * v5: a solid card surface with a hairline above it. No blur. Respects
 * `env(safe-area-inset-bottom)` and gives every item a >=48px target.
 */
export function BottomBar() {
  const pathname = usePathname();
  const coachEnabled = useCoachEnabled();
  const items = visibleNavItems(coachEnabled);

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-card">
      <div className="mx-auto w-full max-w-[1440px] px-2 pb-safe pt-2">
        <div className="flex items-stretch justify-between gap-1">
          {items.map((item) => {
            const active = isActiveRoute(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-12 flex-1 flex-col items-center justify-center gap-1 rounded-control px-2 py-1 text-[11px] transition-colors duration-[120ms] ease-out-soft",
                  active ? "font-medium text-accent-ink" : "text-muted hover:text-fg",
                )}
              >
                <Icon aria-hidden className="h-5 w-5" strokeWidth={1.5} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
        <div className="mt-2 flex justify-center empty:hidden">
          <ActiveWorkoutPill />
        </div>
      </div>
    </div>
  );
}
