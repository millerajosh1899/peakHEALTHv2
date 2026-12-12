"use client";

import { useLiveQuery } from "dexie-react-hooks";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleHeader,
} from "@/components/ui/Collapsible";
import { IconTile } from "@/components/ui/IconTile";
import { cn } from "@/lib/cn";
import { META_KEYS, getMeta, setMeta } from "@/lib/meta";

/**
 * §7.9: every Settings subsection is a collapsible list row — an icon tile, bold
 * title, one-line description and chevron. The expanded row uses --accent-soft
 * with a glow, and the last one opened is remembered.
 */
export function SettingsSection({
  id,
  icon,
  title,
  description,
  children,
  trailing,
}: {
  id: string;
  icon?: LucideIcon;
  title: string;
  description?: string;
  children: ReactNode;
  trailing?: ReactNode;
}) {
  const lastOpened = useLiveQuery(() => getMeta(META_KEYS.lastSettingsSection), []);
  const open = lastOpened === id;

  return (
    <Collapsible
      open={open}
      onOpenChange={(next) => {
        void setMeta(META_KEYS.lastSettingsSection, next ? id : "");
      }}
      className={cn(
        "card-edge overflow-hidden rounded-card border bg-card transition-colors duration-[120ms] ease-out-soft",
        open ? "border-hairline" : "border-hairline",
      )}
    >
      <CollapsibleHeader trailing={trailing}>
        <span className="flex items-center gap-3">
          {icon && <IconTile icon={icon} />}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{title}</span>
            {description && (
              <span className="mt-0.5 block truncate text-xs font-normal text-muted">
                {description}
              </span>
            )}
          </span>
        </span>
      </CollapsibleHeader>
      <CollapsibleContent className="border-t border-hairline p-4">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
