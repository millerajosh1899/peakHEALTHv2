"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { History as HistoryIcon, MessageSquare, Sun, X } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { cn } from "@/lib/cn";
import { formatTimeOfDay } from "@/lib/dates";
import {
  groupHistory,
  itemPreview,
  type ConversationItem,
} from "../logic/conversation";

function drawerTime(iso: string): string | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : formatTimeOfDay(date);
}

/**
 * §5: past conversations and daily check-ins, behind an on-demand panel.
 *
 * Radix's dialog primitives (the same library `Sheet` wraps) are used directly
 * because this one is a right-hand slide-over on desktop and a bottom sheet on
 * mobile, rather than the shared centered/bottom `SheetContent` shape.
 */
export function HistoryDrawer({
  open,
  onOpenChange,
  items,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: ConversationItem[];
  onSelect: (item: ConversationItem) => void;
}) {
  const groups = groupHistory(items);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-scrim backdrop-blur-sm" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className={cn(
            "coach-drawer fixed z-50 flex flex-col border border-hairline bg-card text-fg shadow-xl",
            // Mobile: bottom sheet. Desktop: slide-over from the right.
            "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-card",
            "sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[26rem] sm:max-w-[90vw] sm:rounded-none sm:border-y-0 sm:border-r-0",
          )}
        >
          <div className="flex items-start justify-between gap-3 border-b border-hairline p-4">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-sm font-semibold">
                History
              </DialogPrimitive.Title>
              <p className="mt-1 text-xs text-muted">
                {items.length === 0
                  ? "Your past conversations will appear here."
                  : `${items.length} ${items.length === 1 ? "item" : "items"} from your coach`}
              </p>
            </div>
            <DialogPrimitive.Close
              aria-label="Close history"
              className="-m-1 flex h-12 w-12 shrink-0 items-center justify-center rounded-card text-muted hover:bg-raised hover:text-fg active:bg-raised"
            >
              <X aria-hidden className="h-5 w-5" />
            </DialogPrimitive.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3 pb-safe">
            {items.length === 0 ? (
              <EmptyState
                icon={HistoryIcon}
                title="No history yet"
                description="Ask your coach something and it will be saved here."
              />
            ) : (
              groups.map((group) => (
                <section key={group.label} className="mb-4">
                  <h3 className="px-2 pb-2 text-[11px] font-medium uppercase tracking-wider text-muted">
                    {group.label}
                  </h3>
                  <ul className="space-y-1">
                    {group.items.map((item) => {
                      const preview = itemPreview(item);
                      const time = drawerTime(item.createdAt);
                      const title =
                        item.kind === "daily" ? "Daily check-in" : item.question;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => onSelect(item)}
                            className="flex w-full items-start gap-3 rounded-card px-2 py-3 text-left hover:bg-raised active:bg-raised"
                          >
                            <span
                              aria-hidden
                              className={cn(
                                "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                                item.kind === "daily"
                                  ? "bg-accent-soft text-accent"
                                  : "bg-raised text-muted",
                              )}
                            >
                              {item.kind === "daily" ? (
                                <Sun className="h-4 w-4" />
                              ) : (
                                <MessageSquare className="h-4 w-4" />
                              )}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-baseline justify-between gap-2">
                                <span className="truncate text-sm font-medium">
                                  {title}
                                </span>
                                {time && (
                                  <span className="tnum shrink-0 font-mono text-[11px] text-muted">
                                    {time}
                                  </span>
                                )}
                              </span>
                              {preview && (
                                <span className="mt-0.5 line-clamp-2 block text-xs text-muted">
                                  {preview}
                                </span>
                              )}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
