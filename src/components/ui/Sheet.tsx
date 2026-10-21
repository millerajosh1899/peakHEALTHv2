"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * §11: one `Sheet` component that is a bottom sheet on mobile and a centered
 * dialog on desktop. Every modal in the app (plate calculator, exercise
 * analytics, filters, confirmations) goes through this so the behaviour and the
 * accessibility wiring exist once.
 */
export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;

export function SheetContent({
  className,
  children,
  title,
  description,
  ...props
}: DialogPrimitive.DialogContentProps & {
  title: string;
  description?: string;
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-scrim backdrop-blur-sm" />
      <DialogPrimitive.Content
        className={cn(
          "fixed z-50 flex flex-col border border-hairline bg-card text-fg shadow-xl",
          // Mobile: bottom sheet. Desktop: centered dialog.
          "inset-x-0 bottom-0 max-h-[90dvh] rounded-t-card",
          "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-full sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-card",
          className,
        )}
        {...props}
      >
        <div className="flex items-start justify-between gap-3 border-b border-hairline p-4">
          <div className="min-w-0">
            <DialogPrimitive.Title className="text-sm font-semibold">
              {title}
            </DialogPrimitive.Title>
            {description && (
              <DialogPrimitive.Description className="mt-1 text-xs text-muted">
                {description}
              </DialogPrimitive.Description>
            )}
          </div>
          <DialogPrimitive.Close
            aria-label="Close"
            className="-m-1 flex h-12 w-12 shrink-0 items-center justify-center rounded-card text-muted hover:bg-raised hover:text-fg active:bg-raised"
          >
            <X aria-hidden className="h-5 w-5" />
          </DialogPrimitive.Close>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-safe">{children}</div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

/** A destructive confirmation sheet, used for every delete in the app. */
export function ConfirmSheet({
  open,
  onOpenChange,
  title,
  message,
  confirmLabel = "Delete",
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={title}>
        <div className="space-y-4">
          <div className="text-sm text-muted">{message}</div>
          {children}
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="h-12 rounded-card border border-hairline px-4 text-sm font-medium hover:bg-raised active:bg-raised"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirm();
                onOpenChange(false);
              }}
              className="h-12 rounded-card bg-danger px-4 text-sm font-medium text-on-danger hover:brightness-110 active:brightness-95"
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
