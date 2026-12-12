"use client";

import type { ReactNode } from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleHeader,
} from "@/components/ui/Collapsible";
import { ViewToggle } from "@/components/ui/ViewToggle";
import { SectionFilterBar, type FilterKey, type FilterOptions } from "./SectionFilterBar";
import type { SectionState } from "../useSectionState";

/**
 * §7.8: "Collapsible dashboard sections. Each section has a Chart/Table toggle
 * and its own filter bar."
 *
 * The filter bar and the toggle live in the header area so a dashboard's controls
 * are in the same place on every section.
 *
 * `open` is **controlled by the section** rather than held here, which lets a
 * section skip its own aggregation while collapsed — see `sections-a`/`sections-b`.
 *
 * v5: 20px padding, a 13px description in the muted role, and no colour on the
 * header. The chart inside is the only thing that carries the accent.
 */
export function AnalyticsSection({
  id,
  title,
  description,
  filters,
  options,
  state,
  onStateChange,
  open,
  onOpenChange,
  children,
}: {
  id: string;
  title: string;
  description: string;
  filters: FilterKey[];
  options: FilterOptions;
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
      className="card-edge overflow-hidden rounded-card border border-hairline bg-card"
    >
      <CollapsibleHeader
        action={
          <ViewToggle
            value={state.view}
            onChange={(view) => onStateChange({ view })}
            label={title}
          />
        }
      >
        <span className="block">{title}</span>
        <span className="mt-1 block text-[13px] font-normal text-muted">{description}</span>
      </CollapsibleHeader>

      <CollapsibleContent>
        <SectionFilterBar
          sectionId={id}
          show={filters}
          state={state}
          onChange={onStateChange}
          options={options}
        />
        <div className="p-5">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}
