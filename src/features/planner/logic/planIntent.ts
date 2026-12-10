/**
 * Planner P5.3: does this Coach message ask for a plan, and for how long?
 *
 * Pure and strict: the chip appears only when the message says "plan" and gives
 * a length the form can hold (15–120 min). A question that happens to mention a
 * plan, or a number, must not turn into a shortcut.
 */
import { MAX_MINUTES, MIN_MINUTES } from "./request";

/** "plan", "plans", "planned", "planning" — but not "plant". */
const PLAN_WORD = /\bplan(s|ned|ning)?\b/;
/** The first number, with an optional unit. */
const LENGTH = /\b(\d{1,3})\s*(minutes?|mins?|m|hours?|hrs?|h)?\b/;

export function planMinutesFromText(text: string): number | null {
  const lower = text.toLowerCase();
  if (!PLAN_WORD.test(lower)) return null;

  const match = LENGTH.exec(lower);
  if (!match) return null;

  const value = Number.parseInt(match[1], 10);
  if (!Number.isFinite(value)) return null;

  const unit = match[2] ?? "";
  const minutes = unit.startsWith("h") ? value * 60 : value;
  if (minutes < MIN_MINUTES || minutes > MAX_MINUTES) return null;
  return minutes;
}

/** The chip's label: "Build a 40-min plan". */
export function planSuggestionLabel(minutes: number): string {
  return `Build a ${minutes}-min plan`;
}
