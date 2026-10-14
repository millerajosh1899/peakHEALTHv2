"use client";

import { AlertTriangle, CircleAlert, Info } from "lucide-react";
import { formatLabel } from "../logic/plan-import";
import type { ImportCounts, ImportReport } from "../logic/types";

/** The counts, in the order they appear in the preview (§10). */
const COUNT_LABELS: Array<[keyof ImportCounts, string]> = [
  ["gyms", "Gyms"],
  ["muscleGroups", "Muscle groups"],
  ["equipment", "Equipment"],
  ["setTypes", "Rep types"],
  ["plates", "Plates"],
  ["exercises", "Exercises"],
  ["splits", "Splits"],
  ["splitDays", "Split days"],
  ["workouts", "Workouts"],
  ["workoutExercises", "Exercises logged"],
  ["sets", "Sets"],
  ["bodyWeights", "Weigh-ins"],
];

/**
 * A collapsible list of notes.
 *
 * `tone` picks the icon: warnings are amber, skips are red, everything else is
 * neutral. Empty lists render nothing, so the preview stays short on a clean file.
 */
function NoteList({
  title,
  items,
  tone = "info",
}: {
  title: string;
  items: string[];
  tone?: "info" | "warn" | "error";
}) {
  if (items.length === 0) return null;

  const Icon = tone === "error" ? CircleAlert : tone === "warn" ? AlertTriangle : Info;
  const color = tone === "error" ? "text-danger" : tone === "warn" ? "text-amber-500" : "text-muted";

  return (
    <details className="rounded-card border border-hairline">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 text-sm">
        <Icon aria-hidden className={`h-4 w-4 shrink-0 ${color}`} />
        <span className="flex-1 font-medium">{title}</span>
        <span className="tnum text-xs text-muted">{items.length}</span>
      </summary>
      <ul className="space-y-1 border-t border-hairline px-3 py-2 text-xs text-muted">
        {items.map((item, index) => (
          <li key={`${index}-${item.slice(0, 24)}`} className="break-words">
            {item}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** §10 dry-run preview: exactly what the import will write, and what it will not. */
export function ImportReportView({ report }: { report: ImportReport }) {
  const rows = COUNT_LABELS.filter(([key]) => report.counts[key] > 0);

  return (
    <div className="space-y-3">
      <div className="rounded-card border border-hairline bg-raised p-3">
        <p className="text-sm font-medium">Detected: {formatLabel(report.format)}</p>

        {rows.length === 0 ? (
          <p className="mt-1 text-sm text-muted">
            Nothing new to import — this file is already in your library.
          </p>
        ) : (
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
            {rows.map(([key, label]) => (
              <div key={key} className="flex items-baseline justify-between gap-2">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="tnum font-mono text-sm">{report.counts[key]}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <NoteList title="Warnings" items={report.warnings} tone="warn" />
      <NoteList title="Fields with no home in v2" items={report.dropped} />
      <NoteList title="Worth a look" items={report.needsReview} tone="warn" />
      <NoteList title="Unusual durations" items={report.flaggedDurations} tone="warn" />
      <NoteList title="Duplicate exercise names" items={report.duplicateExercises} />
      <NoteList title="Rows skipped" items={report.skipped} tone="error" />
    </div>
  );
}
