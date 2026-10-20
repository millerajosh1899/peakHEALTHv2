"use client";

import type { ReactNode } from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleHeader,
} from "@/components/ui/Collapsible";
import { ViewToggle } from "@/components/ui/ViewToggle";
import type { SectionState } from "../useSectionState";

/**
 * §7.8: "Collapsible dashboard sections. Each section has a Chart/Table toggle."
 *
 * The dashboard-wide filters live in the page header now, so a section only
 * carries its title, description, view toggle and collapsible body.
 */
export function AnalyticsSection({
  title,
  description,
  state,
  onStateChange,
  open,
  onOpenChange,
  children,
}: {
  title: string;
  description: string;
  state: SectionState;
  onStateChange: (patch: Partial<SectionState>) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className="card-edge rounded-card border border-hairline bg-card"
    >
      <CollapsibleHeader
        trailing={
          <ViewToggle
            value={state.view}
            onChange={(view) => onStateChange({ view })}
            label={title}
          />
        }
      >
        <span className="block">{title}</span>
        <span className="mt-0.5 block text-xs font-normal text-muted">{description}</span>
      </CollapsibleHeader>

      <CollapsibleContent>
        <div className="p-4">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}
