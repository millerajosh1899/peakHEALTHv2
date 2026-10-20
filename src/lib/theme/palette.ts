/**
 * §11 fixed semantic palettes: muscle groups and weight plates (§2, Layer 3).
 * These do NOT follow the accent — they carry meaning.
 */

const MUSCLE_BUCKETS: Record<string, string> = {
  chest: "#f97316",
  pecs: "#f97316",
  back: "#8b5cf6",
  lats: "#8b5cf6",
  traps: "#8b5cf6",
  legs: "#3b82f6",
  quads: "#3b82f6",
  quadriceps: "#3b82f6",
  hamstrings: "#3b82f6",
  glutes: "#3b82f6",
  calves: "#3b82f6",
  shoulders: "#22c55e",
  delts: "#22c55e",
  arms: "#ef4444",
  biceps: "#ef4444",
  triceps: "#ef4444",
  forearms: "#ef4444",
  other: "#64748b",
  core: "#14b8a6",
  abs: "#14b8a6",
  cardio: "#0ea5e9",
  "full body": "#a855f7",
};

const MUSCLE_EXTRA = [
  "#ec4899",
  "#14b8a6",
  "#a855f7",
  "#0ea5e9",
  "#84cc16",
  "#f43f5e",
  "#06b6d4",
  "#eab308",
];

function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Deterministic muscle-group color (hashes the name for custom groups). */
export function muscleColor(name: string): string {
  const key = name.trim().toLowerCase();
  if (MUSCLE_BUCKETS[key]) return MUSCLE_BUCKETS[key];
  return MUSCLE_EXTRA[fnv1a(key) % MUSCLE_EXTRA.length];
}

const PLATE_BUCKETS: Record<string, string> = {
  "45": "#3b82f6",
  "25": "#22c55e",
  "10": "#f59e0b",
  "5": "#ef4444",
  "2.5": "#94a3b8",
  "20": "#3b82f6",
  "15": "#8b5cf6",
  "1.25": "#94a3b8",
};

/** Plate color by weight; fallback gray for custom plates. */
export function plateColor(weight: number): string {
  return PLATE_BUCKETS[String(weight)] ?? "#64748b";
}

/** Fixed semantic colors, for JS-driven visuals (charts, badges). */
export const SEMANTIC = {
  success: "#22c55e",
  danger: "#ef4444",
  warning: "#f59e0b",
  prGold: "#f5b70a",
} as const;
