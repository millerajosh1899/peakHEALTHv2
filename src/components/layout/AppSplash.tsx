import { Dumbbell } from "lucide-react";

/**
 * Shown while the local database is being seeded on first run (§11 skeletons).
 * Deliberately dependency-free so it renders instantly.
 */
export function AppSplash() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3">
      <Dumbbell aria-hidden className="h-8 w-8 animate-pulse text-accent" />
      <p className="text-sm text-muted">Preparing your ledger…</p>
    </div>
  );
}
