import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

/** §11: skeleton loaders while Dexie live queries resolve. */
export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden
      className={cn("animate-pulse rounded-card bg-raised", className)}
      {...props}
    />
  );
}

/** A card-shaped skeleton used by the dashboard and list screens. */
export function SkeletonCard({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("rounded-card border border-hairline bg-card p-4", className)}
      {...props}
    >
      <Skeleton className="h-4 w-24" />
      <Skeleton className="mt-3 h-8 w-40" />
      <Skeleton className="mt-3 h-3 w-full" />
    </div>
  );
}
