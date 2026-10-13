"use client";

import { Trophy } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import type { PrRecord, SetType, WeightUnit } from "@/lib/db-types";
import { prLabels } from "@/features/prs";
import { formatWeight } from "@/lib/units";
import type { WorkoutDetailExercise } from "../detail-repo";

/**
 * §7.7 overview: "each exercise with its notes and its sets. PR sets are
 * highlighted with labels (`Weight PR`, `Rep PR`) and the board scope."
 */
export function WorkoutDetailExercise({
  exercise,
  setTypes,
  unit,
  scopeLabels,
}: {
  exercise: WorkoutDetailExercise;
  setTypes: SetType[];
  unit: WeightUnit;
  /** scope value -> display name, for the PR label's board qualifier. */
  scopeLabels: Record<string, string>;
}) {
  const typeName = (id: string) => setTypes.find((type) => type.id === id)?.name ?? "—";

  return (
    <section className="card-edge rounded-card border border-hairline bg-card">
      <header className="border-b border-hairline px-4 py-3">
        <h3 className="text-sm font-semibold">
          {exercise.name}
          {exercise.isArchived && <span className="text-muted"> (archived)</span>}
        </h3>
        {exercise.notes.trim() && (
          <p className="mt-1 whitespace-pre-wrap text-xs text-muted">{exercise.notes}</p>
        )}
        {exercise.workoutNotes.trim() && (
          <p className="mt-1 whitespace-pre-wrap text-xs text-accent">
            {exercise.workoutNotes}
          </p>
        )}
      </header>

      {exercise.sets.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted">No sets were logged.</p>
      ) : (
        <ul className="divide-y divide-hairline">
          {exercise.sets.map((set, index) => {
            const records: PrRecord[] = exercise.recordsBySetId.get(set.id) ?? [];
            const scopes = [
              ...new Set(
                records.map((record) => scopeLabels[record.scope] ?? record.scope),
              ),
            ].join(", ");

            return (
              <li
                key={set.id}
                className={
                  set.completed
                    ? "border-l-2 border-accent py-2 pl-3 pr-4"
                    : "border-l-2 border-transparent py-2 pl-3 pr-4"
                }
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="tnum w-5 shrink-0 text-center font-mono text-xs text-muted">
                    {index + 1}
                  </span>
                  <Chip>{typeName(set.set_type_id)}</Chip>
                  <span className="tnum font-mono text-sm">
                    {formatWeight(set.weight, unit)} × {set.reps}
                  </span>
                  {!set.completed && <Chip tone="neutral">Not completed</Chip>}
                </div>

                {records.length > 0 && (
                  <p className="mt-1 flex flex-wrap items-center gap-1 pl-7 text-xs text-accent">
                    <Trophy aria-hidden className="h-3 w-3" />
                    {records.length > 0 && (
                      <span className="font-medium">
                        {[...new Set(records.flatMap((record) => prLabels(record)))].join(
                          " + ",
                        )}
                      </span>
                    )}
                    {scopes && <span className="text-muted">({scopes})</span>}
                  </p>
                )}

                {set.plate_config && (
                  <p className="tnum mt-1 pl-7 font-mono text-xs text-muted">
                    bar {set.plate_config.bar} +{" "}
                    {Object.entries(set.plate_config.plates)
                      .flatMap(([weight, count]) =>
                        Array.from({ length: count }, () => weight),
                      )
                      .join(" + ") || "no plates"}{" "}
                    per side
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
