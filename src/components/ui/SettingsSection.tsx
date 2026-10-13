"use client";

import { useLiveQuery } from "dexie-react-hooks";
import type { ReactNode } from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleHeader,
} from "@/components/ui/Collapsible";
import { META_KEYS, getMeta, setMeta } from "@/lib/meta";

/**
 * §7.9: every Settings subsection is a collapsible card, all collapsed by
 * default, and the last one opened is remembered.
 *
 * The open state is **derived from the database** rather than held in local
 * state, which is what "the last one opened is remembered" means literally: it
 * survives a reload, and only one section is open at a time.
 */
export function SettingsSection({
  id,
  title,
  description,
  children,
  trailing,
}: {
  id: string;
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
      className="rounded-card border border-hairline bg-card card-edge"
    >
      <CollapsibleHeader trailing={trailing}>
        <span className="block">{title}</span>
        {description && (
          <span className="mt-0.5 block text-xs font-normal text-muted">
            {description}
          </span>
        )}
      </CollapsibleHeader>
      <CollapsibleContent className="border-t border-hairline p-4">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
