/**
 * Planner P4.2: the request form's values, defaults and remembered draft.
 *
 * Pure: no React, no database. The last request lives in `localStorage` because
 * it is a per-device convenience, not user data.
 */
import type { PlanEnergy, PlanFocus, PlanRequest } from "@/lib/sync/apiTypes";

/** The chips the brief asks for, in minutes. */
export const MINUTE_CHOICES = [20, 30, 45, 60, 75, 90] as const;

export const MIN_MINUTES = 15;
export const MAX_MINUTES = 120;
export const DEFAULT_MINUTES = 45;
export const MAX_NOTE_LENGTH = 200;
export const MAX_AVOID = 20;

export const DEFAULT_REQUEST: PlanRequest = {
  minutes: DEFAULT_MINUTES,
  focus: "auto",
  energy: "normal",
  avoid: [],
};

export const FOCUS_OPTIONS: ReadonlyArray<{ value: PlanFocus; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: "upper", label: "Upper" },
  { value: "lower", label: "Lower" },
  { value: "push", label: "Push" },
  { value: "pull", label: "Pull" },
  { value: "legs", label: "Legs" },
  { value: "full_body", label: "Full body" },
];

export const ENERGY_OPTIONS: ReadonlyArray<{ value: PlanEnergy; label: string }> = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
];

/**
 * Movement patterns the athlete can avoid.
 *
 * The planner's tag map is Josh's, so these are bare words, not ids: they go into
 * `avoid` beside exercise ids, which the engine can match.
 */
export const MOVEMENT_PATTERNS = [
  "push",
  "pull",
  "squat",
  "hinge",
  "lunge",
  "carry",
  "core",
  "cardio",
] as const;

/** Distinguishes a pattern id from an exercise id in the multi-select. */
export const PATTERN_PREFIX = "pattern:";

export const PATTERN_OPTIONS = MOVEMENT_PATTERNS.map((name) => ({
  id: `${PATTERN_PREFIX}${name}`,
  label: name.charAt(0).toUpperCase() + name.slice(1),
}));

/** `localStorage` key for the remembered request. */
export const LAST_REQUEST_KEY = "peakhealth.planner.lastRequest";

function isFocus(value: unknown): value is PlanFocus {
  return FOCUS_OPTIONS.some((option) => option.value === value);
}

function isEnergy(value: unknown): value is PlanEnergy {
  return ENERGY_OPTIONS.some((option) => option.value === value);
}

/** Round to whole minutes and hold it inside the form's range. */
export function clampMinutes(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_MINUTES;
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(value)));
}

/** The avoid list the request sends, in the contract's shape. */
export function avoidedValues(ids: readonly string[]): string[] {
  return ids
    .map((id) => (id.startsWith(PATTERN_PREFIX) ? id.slice(PATTERN_PREFIX.length) : id))
    .filter((value) => value.length > 0)
    .slice(0, MAX_AVOID);
}

/**
 * Coerce anything read from storage or a plan into a valid request, so a bad
 * saved value cannot make the form unsendable.
 */
export function sanitiseRequest(value: unknown): PlanRequest {
  if (typeof value !== "object" || value === null) return { ...DEFAULT_REQUEST };
  const candidate = value as Partial<PlanRequest>;
  const avoid = Array.isArray(candidate.avoid)
    ? candidate.avoid.filter((item): item is string => typeof item === "string").slice(0, MAX_AVOID)
    : [];
  const note = typeof candidate.note === "string" ? candidate.note.slice(0, MAX_NOTE_LENGTH) : "";

  return {
    minutes: clampMinutes(Number(candidate.minutes)),
    focus: isFocus(candidate.focus) ? candidate.focus : DEFAULT_REQUEST.focus,
    energy: isEnergy(candidate.energy) ? candidate.energy : DEFAULT_REQUEST.energy,
    avoid,
    ...(note.trim() ? { note: note.trim() } : {}),
  };
}

/** The request to send: trimmed note, no empty optional field. */
export function requestForSubmit(request: PlanRequest): PlanRequest {
  const safe = sanitiseRequest(request);
  const note = safe.note?.trim();
  return {
    ...safe,
    minutes: clampMinutes(safe.minutes),
    avoid: safe.avoid.slice(0, MAX_AVOID),
    ...(note ? { note: note.slice(0, MAX_NOTE_LENGTH) } : {}),
  };
}

/** The remembered request, or the defaults when there is none. */
export function readLastRequest(storage?: Storage): PlanRequest {
  const target = storage ?? (typeof window === "undefined" ? undefined : window.localStorage);
  if (!target) return { ...DEFAULT_REQUEST };
  try {
    const raw = target.getItem(LAST_REQUEST_KEY);
    if (!raw) return { ...DEFAULT_REQUEST };
    return sanitiseRequest(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_REQUEST };
  }
}

export function writeLastRequest(request: PlanRequest, storage?: Storage): void {
  const target = storage ?? (typeof window === "undefined" ? undefined : window.localStorage);
  if (!target) return;
  try {
    target.setItem(LAST_REQUEST_KEY, JSON.stringify(requestForSubmit(request)));
  } catch {
    // A full or blocked storage only loses the convenience, not the plan.
  }
}

/** "45 min · Auto · Normal energy" for the preview header. */
export function requestSummary(request: PlanRequest): string {
  const focus = FOCUS_OPTIONS.find((option) => option.value === request.focus)?.label ?? "Auto";
  const energy = ENERGY_OPTIONS.find((option) => option.value === request.energy)?.label ?? "Normal";
  return `${request.minutes} min · ${focus} · ${energy} energy`;
}
