/**
 * v1 JSON → workouts, sets and body weights (§10.1). **Pure**.
 *
 * The subtle part is timing. A v1 workout is either a **live record**
 * (`date === startTime`) or a **back-filled** one (`date` is midnight UTC and
 * `startTime` is when it was entered). The brief specifies different handling for
 * each, and getting it wrong silently shifts a lifter's entire history.
 */

export interface V1Set {
  id: string;
  weight?: number;
  reps?: number;
  completed?: boolean;
  type?: string;
  distance?: number;
  speed?: number;
  /** Cardio only: `"15"` means 15 minutes, `"20:12"` means mm:ss. */
  time?: string | number;
}

export interface V1HistoryExercise {
  exerciseId: string;
  notes?: string;
  sets?: V1Set[];
}

export interface V1HistoryEntry {
  id: string;
  title?: string;
  date: string;
  startTime?: string;
  duration?: number;
  notes?: string;
  focus?: string;
  gymId?: string;
  exercises?: V1HistoryExercise[];
}

export interface V1WeightLog {
  id: string;
  date: string;
  value: number;
}

/** §10.1: legacy set-type names mapped onto ours. */
const SET_TYPE_ALIASES: Record<string, string> = {
  working: "Working Set",
  workset: "Working Set",
  warmup: "Warm-up",
  warm: "Warm-up",
  drop: "Drop Set",
  dropset: "Drop Set",
  cooldown: "Cool-down",
  cool: "Cool-down",
};

export function mapSetTypeName(value: string | undefined): string {
  if (!value) return "Working Set";
  const normalized = value.toLowerCase().replace(/[\s_-]/g, "");
  return SET_TYPE_ALIASES[normalized] ?? value.trim();
}

/**
 * Parse a legacy cardio `time` value into seconds.
 *
 * §10.1: `"15"` = 15 minutes, `"20:12"` = 20 minutes 12 seconds. A bare number is
 * treated as minutes, matching the legacy app's input field.
 */
export function parseLegacyTime(value: string | number | undefined): number | null {
  if (value === undefined || value === null || value === "") return null;

  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? Math.round(value * 60) : null;
  }

  const text = value.trim();
  if (!text) return null;

  if (text.includes(":")) {
    const parts = text.split(":").map((part) => Number.parseInt(part, 10));
    if (parts.some((part) => !Number.isFinite(part))) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
  }

  const minutes = Number.parseFloat(text);
  return Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes * 60) : null;
}

/** The `M/D` suffix of a legacy title, or null when there is none. */
export function titleMonthDay(title: string): { month: number; day: number } | null {
  const match = title.match(/\s*-\s*(\d{1,2})\/(\d{1,2})\s*$/);
  if (!match) return null;

  const month = Number.parseInt(match[1], 10);
  const day = Number.parseInt(match[2], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { month, day };
}

/** 12:00 **local** on a given local calendar day, as ISO UTC. */
export function localNoonIso(year: number, month: number, day: number): string {
  return new Date(year, month - 1, day, 12, 0, 0).toISOString();
}

/** Durations outside 5 minutes – 4 hours are flagged but kept (§10.1). */
export const MIN_PLAUSIBLE_DURATION = 5 * 60;
export const MAX_PLAUSIBLE_DURATION = 4 * 60 * 60;

export interface ResolvedTiming {
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number | null;
  backFilled: boolean;
}

/**
 * Resolve a v1 workout's timing.
 *
 * Live record: `started_at = startTime`, `duration_seconds = duration`,
 * `ended_at = started_at + duration`.
 *
 * Back-filled: the workout day comes from the title's `M/D` suffix (year taken
 * from `date`), else the UTC date of `date`; `started_at` is 12:00 local on that
 * day and `duration_seconds` is null, because the legacy duration measured the
 * moment of entry rather than the session.
 */
export function resolveV1Timing(entry: V1HistoryEntry): ResolvedTiming {
  const dateIso = entry.date;
  const startTime = entry.startTime;

  if (startTime && startTime === dateIso) {
    const started = new Date(startTime);
    const duration =
      typeof entry.duration === "number" && Number.isFinite(entry.duration)
        ? Math.round(entry.duration)
        : null;

    return {
      startedAt: started.toISOString(),
      endedAt: duration === null ? null : new Date(started.getTime() + duration * 1000).toISOString(),
      durationSeconds: duration,
      backFilled: false,
    };
  }

  const date = new Date(dateIso);
  const suffix = titleMonthDay(entry.title ?? "");

  const year = Number.isNaN(date.getTime()) ? new Date().getFullYear() : date.getUTCFullYear();
  const month = suffix ? suffix.month : date.getUTCMonth() + 1;
  const day = suffix ? suffix.day : date.getUTCDate();

  return {
    startedAt: localNoonIso(year, month, day),
    endedAt: null,
    durationSeconds: null,
    backFilled: true,
  };
}

/** The focus label, defaulting to "Custom" for an empty legacy focus. */
export function resolveFocusLabel(focus: string | undefined): string {
  const trimmed = (focus ?? "").trim();
  return trimmed || "Custom";
}
