"use client";

import { AnalyticsContent } from "@/features/analytics";

/**
 * §7.8 Analytics route.
 *
 * A thin page: the dashboards and their filters live in the analytics feature,
 * because every one of them is pure logic over a shared snapshot.
 */
export default function AnalyticsPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">Analytics</h1>
        <p className="mt-1 text-sm text-muted">
          Every dashboard keeps its own filters, saved on this device.
        </p>
      </header>

      <div className="mt-6">
        <AnalyticsContent />
      </div>
    </div>
  );
}
