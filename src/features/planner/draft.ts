/**
 * Planner P4.2: the one draft plan, kept in Dexie's `meta` table.
 *
 * `meta` is local-only bookkeeping, so the draft never syncs and needs no new
 * table and no schema version. It survives a reload, which is the point: a
 * preview the athlete did not start yet should still be there.
 */
import type { Plan } from "@/lib/sync/apiTypes";
import { deleteMeta, getMeta, setMeta } from "@/lib/meta";

/** The `meta` key. Also read by tests. */
export const PLANNER_DRAFT_KEY = "plannerDraft";

export interface PlannerDraft {
  plan: Plan;
  warnings: string[];
  savedAt: string;
}

function isPlan(value: unknown): value is Plan {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<Plan>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.title === "string" &&
    Array.isArray(candidate.blocks)
  );
}

export async function savePlannerDraft(
  plan: Plan,
  warnings: string[],
  savedAt: string = new Date().toISOString(),
): Promise<void> {
  const draft: PlannerDraft = { plan, warnings, savedAt };
  await setMeta(PLANNER_DRAFT_KEY, JSON.stringify(draft));
}

/** The stored draft, or null when there is none or it is unreadable. */
export async function loadPlannerDraft(): Promise<PlannerDraft | null> {
  const raw = await getMeta(PLANNER_DRAFT_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const candidate = parsed as Partial<PlannerDraft>;
    if (!isPlan(candidate.plan)) return null;
    return {
      plan: candidate.plan,
      warnings: Array.isArray(candidate.warnings)
        ? candidate.warnings.filter((item): item is string => typeof item === "string")
        : [],
      savedAt: typeof candidate.savedAt === "string" ? candidate.savedAt : "",
    };
  } catch {
    return null;
  }
}

export async function clearPlannerDraft(): Promise<void> {
  await deleteMeta(PLANNER_DRAFT_KEY);
}
