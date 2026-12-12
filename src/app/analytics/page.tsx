"use client";

import { AnalyticsContent } from "@/features/analytics";

/**
 * §7.8 Analytics route.
 *
 * A thin page: the dashboards and their filters live in the analytics feature,
 * because every one of them is pure logic over a shared snapshot.
 *
 * v5: the day's numbers lead the page, so there is no icon tile above the title.
 */
export default function AnalyticsPage() {
  return (
    <div className="page">
      <header>
        <h1 className="text-title font-medium">Analytics</h1>
        <p className="mt-1 text-sm text-muted">
          Every dashboard keeps its own filters, saved on this device
        </p>
      </header>

      <div className="mt-6">
        <AnalyticsContent />
      </div>
    </div>
  );
}
