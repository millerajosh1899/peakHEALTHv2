"use client";

import { Trophy, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/cn";

export interface Toast {
  id: string;
  title: string;
  description?: string;
  /** `pr` renders the trophy chip with an accent glow (§11). */
  tone?: "default" | "pr" | "error";
}

interface ToastContextValue {
  show: (toast: Omit<Toast, "id">) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

/**
 * §11: PR badges are trophy chips with an accent glow. The region is
 * `aria-live="polite"` so a PR is announced without stealing focus, and the
 * entrance animation is suppressed by the global `prefers-reduced-motion` rule
 * in `globals.css`.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback(
    (toast: Omit<Toast, "id">) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((current) => [...current, { ...toast, id }]);
      // PR toasts linger longer: the lifter is mid-set and may not be looking.
      const ttl = toast.tone === "pr" ? 6000 : 3500;
      window.setTimeout(() => dismiss(id), ttl);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={cn(
              "pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-card border bg-card p-3 shadow-lg",
              toast.tone === "pr"
                ? "border-pr-gold shadow-[0_0_24px_var(--accent-glow)]"
                : "border-hairline",
              toast.tone === "error" && "border-danger",
            )}
          >
            {toast.tone === "pr" && (
              <Trophy aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-pr-gold" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-xs text-muted">{toast.description}</p>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(toast.id)}
              className="-m-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-raised active:bg-raised"
            >
              <X aria-hidden className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used inside a ToastProvider");
  }
  return context;
}
