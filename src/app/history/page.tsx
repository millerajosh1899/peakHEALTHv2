"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Filter, History as HistoryIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useProfile } from "@/features/profile";
import { db } from "@/lib/db";
import { listLive } from "@/lib/repo";
import { localMonthKey } from "@/lib/dates";
import {
  ActiveFilterChips,
  EMPTY_FILTERS,
  HistoryFiltersSheet,
  HistoryMonthList,
  WorkoutCompare,
  applyHistoryFilters,
  clearFilter,
  countActiveFilters,
  hydrateWorkoutSummaries,
  listHistoryFilterables,
  type ActiveFilterChip,
  type HistoryEntry,
  type HistoryFilters,
  type HistoryMonth,
} from "@/features/history";

const PAGE_SIZE = 12;

/** §7.7 infinite scroll: reveal more cards when the sentinel comes into view. */
function useInfiniteWindow(total: number) {
  const [visible, setVisible] = useState(PAGE_SIZE);
  const sentinel = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = sentinel.current;
    if (!node) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setVisible((current) => Math.min(current + PAGE_SIZE, total));
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [total]);

  return { visible, sentinel };
}

/**
 * §7.7 History: reverse chronological, grouped by month, with a filter sheet,
 * removable active-filter chips and a two-workout Compare view.
 */
export default function HistoryPage() {
  const profile = useProfile();
  const unit = profile?.weight_unit ?? "lbs";

  const filterables = useLiveQuery(() => listHistoryFilterables(), []);
  const gyms = useLiveQuery(
    () => listLive(db.gyms),
    [],
  );
  const splitDays = useLiveQuery(
    () => listLive(db.split_days),
    [],
  );
  const exercises = useLiveQuery(
    () => listLive(db.exercises),
    [],
  );
  const muscleGroups = useLiveQuery(
    () => listLive(db.muscle_groups),
    [],
  );

  const [filters, setFilters] = useState<HistoryFilters>(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  // The light tier: every completed workout with its filterable metadata, no
  // sets. Cheap enough to load eagerly; drives filtering, counts and grouping.
  const filtered = useMemo(() => {
    if (!filterables) return [];
    const pairs = filterables.map((entry) => ({ ...entry.filterable, entry }));
    return applyHistoryFilters(pairs, filters).map((pair) => pair.entry);
  }, [filterables, filters]);

  const { visible, sentinel } = useInfiniteWindow(filtered.length);

  // Hydrate full summaries only for the revealed window, so opening History
  // never scans the whole `sets` table. `visible` grows by PAGE_SIZE on scroll.
  const hydrated = useLiveQuery(
    () => hydrateWorkoutSummaries(filtered.slice(0, visible).map((entry) => entry.workout)),
    [filtered, visible],
  );

  /** Group the hydrated window by local calendar month, newest first. */
  const months = useMemo<HistoryMonth[]>(() => {
    const byMonth = new Map<string, HistoryEntry[]>();
    for (const entry of hydrated ?? []) {
      // AD-8: the month is a local calendar concept.
      const key = localMonthKey(entry.workout.started_at);
      const list = byMonth.get(key) ?? [];
      list.push(entry);
      byMonth.set(key, list);
    }
    return [...byMonth.entries()]
      .map(([monthKey, list]) => ({ monthKey, entries: list }))
      .sort((a, b) => (a.monthKey < b.monthKey ? 1 : -1));
  }, [hydrated]);

  if (!filterables || !gyms || !splitDays || !exercises || !muscleGroups) {
    // Keep the static chrome in the prerendered HTML so LCP settles on the
    // header instead of post-query list content (see dashboard for details).
    return (
      <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-6">
        <header className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">History</h1>
          </div>
          <Button variant="outline" onClick={() => setFiltersOpen(true)}>
            <Filter aria-hidden className="h-4 w-4" />
            Filters
          </Button>
        </header>
        <Skeleton className="mt-6 h-24 w-full" />
        <Skeleton className="mt-2 h-24 w-full" />
      </div>
    );
  }

  const muscleGroupNames = Object.fromEntries(
    muscleGroups.map((group) => [group.id, group.name]),
  );
  const activeCount = countActiveFilters(filters);

  const chips: ActiveFilterChip[] = [];
  if (filters.from) chips.push({ key: "from", label: `From ${filters.from}` });
  if (filters.to) chips.push({ key: "to", label: `To ${filters.to}` });
  if (filters.gymId) {
    chips.push({
      key: "gymId",
      label: gyms.find((gym) => gym.id === filters.gymId)?.name ?? "Gym",
    });
  }
  if (filters.splitDayId) {
    chips.push({
      key: "splitDayId",
      label: splitDays.find((day) => day.id === filters.splitDayId)?.name ?? "Focus",
    });
  }
  if (filters.exerciseId) {
    chips.push({
      key: "exerciseId",
      label: exercises.find((item) => item.id === filters.exerciseId)?.name ?? "Exercise",
    });
  }
  if (filters.muscleGroupId) {
    chips.push({
      key: "muscleGroupId",
      label:
        muscleGroups.find((item) => item.id === filters.muscleGroupId)?.name ??
        "Muscle group",
    });
  }
  if (filters.hasPr) chips.push({ key: "hasPr", label: "Has PR" });

  const selectedEntries = selected
    .map((id) => hydrated?.find((entry) => entry.workout.id === id))
    .filter((entry): entry is HistoryEntry => Boolean(entry));

  /** §7.7: at most two workouts can be compared at once. */
  const toggleSelected = (id: string) =>
    setSelected((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : current.length >= 2
          ? [current[1], id]
          : [...current, id],
    );

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">History</h1>
          <p className="mt-1 text-sm text-muted">
            {filtered.length} workout{filtered.length === 1 ? "" : "s"}
          </p>
        </div>
        <Button variant="outline" onClick={() => setFiltersOpen(true)}>
          <Filter aria-hidden className="h-4 w-4" />
          Filters
          {activeCount > 0 && (
            <span className="tnum ml-1 rounded-full bg-accent px-1.5 font-mono text-xs text-accent-fg">
              {activeCount}
            </span>
          )}
        </Button>
      </header>

      <ActiveFilterChips
        chips={chips}
        onClear={(key) => setFilters((current) => clearFilter(current, key))}
      />

      {selectedEntries.length === 2 && (
        <div className="mt-4">
          <WorkoutCompare
            left={selectedEntries[0]}
            right={selectedEntries[1]}
            unit={unit}
          />
          <Button
            variant="ghost"
            size="sm"
            className="mt-2"
            onClick={() => setSelected([])}
          >
            Clear comparison
          </Button>
        </div>
      )}

      {selected.length === 1 && (
        <p className="mt-3 text-xs text-muted">
          Select one more workout to compare. (1/2)
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={HistoryIcon}
            title={activeCount > 0 ? "No workouts match" : "No workouts yet"}
            description={
              activeCount > 0
                ? "Try clearing a filter."
                : "Finish a workout and it will appear here."
            }
            action={
              activeCount > 0 ? (
                <Button variant="outline" onClick={() => setFilters(EMPTY_FILTERS)}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="mt-4">
          <HistoryMonthList
            months={months}
            visible={visible}
            unit={unit}
            muscleGroupNames={muscleGroupNames}
            selected={selected}
            onToggleSelected={toggleSelected}
          />
          {visible < filtered.length && (
            <div ref={sentinel} className="flex justify-center py-4">
              <span className="text-xs text-muted">Loading more…</span>
            </div>
          )}
        </div>
      )}

      <HistoryFiltersSheet
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        filters={filters}
        onApply={setFilters}
        gyms={gyms.map((gym) => ({ id: gym.id, label: gym.name }))}
        splitDays={splitDays.map((day) => ({ id: day.id, label: day.name }))}
        exercises={exercises.map((exercise) => ({
          id: exercise.id,
          label: exercise.name,
        }))}
        muscleGroups={muscleGroups.map((group) => ({ id: group.id, label: group.name }))}
      />
    </div>
  );
}
