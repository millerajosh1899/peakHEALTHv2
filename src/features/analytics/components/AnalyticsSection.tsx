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
 */
export function AnalyticsSection({
  id,
  code,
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
  /** The A1…A8 label from the brief, so the mapping is obvious in the UI. */
  code: string;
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
      className="card-edge rounded-card border border-hairline bg-card"
    >
      <CollapsibleHeader
        trailing={
          <span className="flex shrink-0 items-center gap-2">
            <span className="rounded-full border border-hairline px-2 py-0.5 font-mono text-[10px] text-muted">
              {code}
            </span>
            <ViewToggle
              value={state.view}
              onChange={(view) => onStateChange({ view })}
              label={title}
            />
          </span>
        }
      >
        <span className="block">{title}</span>
        <span className="mt-0.5 block text-xs font-normal text-muted">{description}</span>
      </CollapsibleHeader>

      <CollapsibleContent>
        <SectionFilterBar
          sectionId={id}
          show={filters}
          state={state}
          onChange={onStateChange}
          options={options}
        />
        <div className="p-4">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}
