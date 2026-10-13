"use client";

import { useLiveQuery } from "dexie-react-hooks";
import type { ReactNode } from "react";
import { useProfile } from "@/features/profile";
import { META_KEYS, getMeta } from "@/lib/meta";
import { useMediaQuery } from "@/lib/use-media-query";
import { BottomBar } from "./BottomBar";
import { SideNav } from "./SideNav";

/**
 * §6: `bottom` is the mobile default; `side` is the default at >=1024px when
 * the user has not picked one. Once the user picks in Settings -> Appearance,
 * that choice wins on every viewport.
 *
 * The side rail is only ever rendered at >=1024px, so a user who pinned "side"
 * and then opens the app on a phone still gets the bottom bar rather than no
 * navigation at all.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const profile = useProfile();
  const pinnedFlag = useLiveQuery(() => getMeta(META_KEYS.navOrientationPinned), []);
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  const userPicked = pinnedFlag === "1";
  const preference = userPicked ? (profile?.nav_orientation ?? "bottom") : isDesktop ? "side" : "bottom";

  const showSide = preference === "side" && isDesktop;

  return (
    <div className="flex min-h-dvh w-full">
      {showSide && <SideNav />}
      <div className="flex min-w-0 flex-1 flex-col">
        <main className={showSide ? "min-w-0 flex-1" : "min-w-0 flex-1 pb-40"}>
          {children}
        </main>
      </div>
      {!showSide && <BottomBar />}
    </div>
  );
}
