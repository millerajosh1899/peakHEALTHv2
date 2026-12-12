"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import { Chip } from "@/components/ui/Chip";
import { formatDateMedium } from "@/lib/dates";
import type { PlanSummary } from "@/lib/sync/apiTypes";
import { adherenceLabel, statusLabel } from "../logic/format";

/**
 * P4.2: the plans the server already has, newest first.
 *
 * Read-only on purpose: opening an old plan is P5's feedback loop, and the list
 * must not look like it can start one.
 *
 * v5: the status is a quiet tag, and the figures are tabular.
 */
export function RecentPlans({
  plans,
  loading,
}: {
  plans: PlanSummary[] | null;
  loading: boolean;
}) {
  if (!loading && (plans === null || plans.length === 0)) return null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-xs text-muted">Recent plans</CardTitle>
      </CardHeader>
      <CardContent>
        {plans === null ? (
          <p className="text-sm text-muted">Loading…</p>
        ) : (
          <ul className="divide-y divide-hairline">
            {plans.map((plan) => {
              const adherence = adherenceLabel(plan.completedSets, plan.plannedSets);
              return (
                <li key={plan.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{plan.title}</p>
                    <p className="tnum mt-1 font-mono text-xs text-muted">
                      {formatDateMedium(plan.created_at)}
                      <span aria-hidden> · </span>
                      {plan.estimated_minutes} min
                      {adherence && (
                        <>
                          <span aria-hidden> · </span>
                          {adherence}
                        </>
                      )}
                    </p>
                  </div>
                  <Chip>{statusLabel(plan.status)}</Chip>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
