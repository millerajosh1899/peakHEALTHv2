"use client";

import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToast } from "@/components/ui/Toast";
import { useProfile } from "@/features/profile";
import { startWorkoutFromPlan } from "@/features/workout";
import {
  adoptAiActivity,
  beginAiActivity,
  endAiActivity,
  startAiStatusPolling,
  useAiActivity,
} from "@/lib/aiBusy";
import { ApiError, type ServerClient } from "@/lib/sync/serverClient";
import type { Plan, PlanRequest, PlanSummary } from "@/lib/sync/apiTypes";
import { NOT_CONNECTED_MESSAGE } from "@/features/coach/logic/conversation";
import { clearPlannerDraft, loadPlannerDraft, savePlannerDraft } from "../draft";
import { listPlannerExercises, type SwapCandidate } from "../swap";
import { PlanPreview } from "./PlanPreview";
import { PlannerForm } from "./PlannerForm";
import { RecentPlans } from "./RecentPlans";
import { SwapSheet } from "./SwapSheet";
import { COACH_BUSY_NOTICE, OFFLINE_NOTICE, plannerErrorText } from "../logic/errors";
import { displayStepToLbs, normalisePlanUnits, weightStep } from "../logic/format";
import {
  changeSets,
  changeWeight,
  removeExercise,
  replaceExercise,
} from "../logic/planEdit";
import { toPlannedWorkout } from "../logic/planWorkout";
import {
  readLastRequest,
  requestForSubmit,
  sanitiseRequest,
  writeLastRequest,
} from "../logic/request";

/** Tests pass a fake; the app uses the real client with `meta`'s token. */
export type PlannerClientFactory = (baseUrl: string) => ServerClient;

/**
 * P4.2/P4.3/P4.4: the Planner sub-tab.
 *
 * It owns the request, the preview and the draft, and it is the only place that
 * turns a plan into a workout. The shared AI lock lives in `@/lib/aiBusy`, so
 * Coach and Planner cannot both hold the server's one request.
 *
 * The sub-tab is always built; the user hides Coach and Planner with the switch
 * in Settings -> Appearance.
 */
export function PlannerPanel({
  connected,
  url,
  createClient,
}: {
  connected: boolean;
  url: string;
  createClient: PlannerClientFactory;
}) {
  const router = useRouter();
  const { show } = useToast();
  const profile = useProfile();
  const activity = useAiActivity();

  const [form, setForm] = useState<PlanRequest>(() => readLastRequest());
  const [plan, setPlan] = useState<Plan | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [recent, setRecent] = useState<PlanSummary[] | null>(null);
  const [exercises, setExercises] = useState<Array<{ id: string; name: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [swapTarget, setSwapTarget] = useState<{ block: number; exercise: number } | null>(null);

  const unit = profile?.weight_unit ?? "lbs";
  const coachBusy = activity !== null && activity.kind === "coach";

  // The factory and the address are the only ways out; keep them in refs so the
  // effects below cannot loop on an inline arrow.
  const factoryRef = useRef(createClient);
  useEffect(() => {
    factoryRef.current = createClient;
  }, [createClient]);
  const stopPollRef = useRef<(() => void) | null>(null);

  const client = useCallback(() => factoryRef.current(url), [url]);

  // P4.2: the draft the athlete did not start yet, plus the exercises the avoid
  // list and the swap picker offer.
  useEffect(() => {
    let cancelled = false;
    void loadPlannerDraft().then((draft) => {
      if (cancelled || !draft) return;
      setPlan(normalisePlanUnits(draft.plan));
      setWarnings(draft.warnings);
      setForm(sanitiseRequest(draft.plan.request));
    });
    void listPlannerExercises().then((rows) => {
      if (!cancelled) setExercises(rows);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  /** Reload the recent plans. Called after a build and a status change, never
   * from an effect body, so the update always follows an await. */
  const refreshRecent = async () => {
    if (!connected || !url) return;
    try {
      setRecent(await factoryRef.current(url).plans(10));
    } catch {
      // A recent list that cannot load is not an error worth a line above the form.
      setRecent([]);
    }
  };

  useEffect(() => {
    if (!connected || !url) return;
    let cancelled = false;
    void factoryRef
      .current(url)
      .plans(10)
      .then((rows) => {
        if (!cancelled) setRecent(rows);
      })
      .catch(() => {
        if (!cancelled) setRecent([]);
      });
    return () => {
      cancelled = true;
    };
  }, [connected, url]);

  // P4.0: stop polling when this panel goes away.
  useEffect(() => {
    return () => {
      stopPollRef.current?.();
      stopPollRef.current = null;
    };
  }, []);

  const applyPlan = async (next: Plan) => {
    setPlan(next);
    await savePlannerDraft(next, warnings);
  };

  const startPolling = () => {
    stopPollRef.current?.();
    stopPollRef.current = startAiStatusPolling(() => client().aiStatus());
  };

  const build = async () => {
    if (!connected || !url || busy || coachBusy) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setError(OFFLINE_NOTICE);
      return;
    }

    const request = requestForSubmit(form);
    const key = beginAiActivity("planner").requestKey;
    setBusy(true);
    setError(null);

    try {
      const response = await client().createPlan(request);
      const next = normalisePlanUnits(response.plan);
      const nextWarnings = response.warnings ?? [];
      setPlan(next);
      setWarnings(nextWarnings);
      writeLastRequest(request);
      await savePlannerDraft(next, nextWarnings);
      await refreshRecent();
    } catch (failure) {
      if (failure instanceof ApiError && failure.kind === "ai_busy") {
        // The other sub-tab holds the server's lock: adopt it and wait it out.
        adoptAiActivity(failure.activeKind ?? "coach");
        startPolling();
        setError(null);
      } else if (failure instanceof ApiError) {
        setError(plannerErrorText(failure));
      } else {
        setError(plannerErrorText(new ApiError("server")));
      }
    } finally {
      endAiActivity(key);
      setBusy(false);
    }
  };

  const discard = async () => {
    if (!plan) return;
    const id = plan.id;
    setPlan(null);
    setWarnings([]);
    setError(null);
    await clearPlannerDraft();
    void client()
      .setPlanStatus(id, { status: "discarded" })
      .catch(() => undefined);
    await refreshRecent();
  };

  const rebuild = () => {
    if (!plan) return;
    const next = sanitiseRequest(plan.request);
    setForm(next);
    writeLastRequest(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const pickSwap = async (candidate: SwapCandidate) => {
    const target = swapTarget;
    setSwapTarget(null);
    if (!plan || !target) return;

    let next: Plan;
    try {
      const suggestions = await client().planLoad([candidate.id]);
      const match =
        suggestions.find((suggestion) => suggestion.exerciseId === candidate.id) ?? suggestions[0];
      next = replaceExercise(plan, target.block, target.exercise, {
        exerciseId: candidate.id,
        exerciseName: candidate.name,
        ...(match
          ? {
              sets: match.sets,
              repMin: match.repMin,
              repMax: match.repMax,
              weight: match.weight,
              weightUnit: match.weightUnit,
              loadSource: match.loadSource,
              loadReason: match.loadReason,
            }
          : {}),
      });
    } catch {
      // The brief's fallback: no numbers, so the athlete picks the weight.
      next = replaceExercise(plan, target.block, target.exercise, {
        exerciseId: candidate.id,
        exerciseName: candidate.name,
        weight: null,
        weightUnit: "lb",
        loadSource: "athlete_choice",
        loadReason: "",
      });
    }
    await applyPlan(next);
  };

  const start = async () => {
    if (!plan || starting) return;
    const { title, exercises: planned, skipped } = toPlannedWorkout(plan);
    if (planned.length === 0) {
      setError("This plan has no sets to start. Build another one.");
      return;
    }

    setStarting(true);
    setError(null);
    try {
      const workout = await startWorkoutFromPlan({
        planId: plan.id,
        title,
        gymId: profile?.last_gym_id ?? null,
        gymOther: null,
        splitDayId: null,
        exercises: planned,
      });
      await clearPlannerDraft();
      void client()
        .setPlanStatus(plan.id, { status: "started", workout_id: workout.id })
        .catch(() => undefined);
      if (skipped.length > 0) {
        show({
          title: "Some exercises were left out",
          description: skipped.join(", "),
        });
      }
      router.push("/workout/live/");
    } catch (failure) {
      setError(
        failure instanceof Error && failure.message
          ? failure.message
          : "Could not start the workout.",
      );
      setStarting(false);
    }
  };

  if (!connected) {
    return (
      <EmptyState
        icon={MessageCircle}
        title={NOT_CONNECTED_MESSAGE}
        action={
          <Button asChild variant="secondary">
            <Link href="/settings/">Data management</Link>
          </Button>
        }
      />
    );
  }

  const swapExercise =
    swapTarget && plan
      ? (plan.blocks[swapTarget.block]?.exercises[swapTarget.exercise] ?? null)
      : null;

  return (
    <div className="space-y-4">
      <PlannerForm
        value={form}
        exercises={exercises}
        busy={busy}
        blocked={coachBusy}
        blockedNotice={coachBusy ? COACH_BUSY_NOTICE : null}
        offline={typeof navigator !== "undefined" && navigator.onLine === false}
        onChange={setForm}
        onSubmit={() => void build()}
      />

      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}

      {plan && (
        <PlanPreview
          plan={plan}
          warnings={warnings}
          unit={unit}
          starting={starting}
          onRemove={(block, exercise) => void applyPlan(removeExercise(plan, block, exercise))}
          onSwap={(block, exercise) => setSwapTarget({ block, exercise })}
          onChangeSets={(block, exercise, delta) =>
            void applyPlan(changeSets(plan, block, exercise, delta))
          }
          onChangeWeight={(block, exercise, delta) =>
            void applyPlan(
              changeWeight(plan, block, exercise, delta, displayStepToLbs(unit, weightStep(unit))),
            )
          }
          onRebuild={rebuild}
          onDiscard={() => void discard()}
          onStart={() => void start()}
        />
      )}

      <RecentPlans plans={recent} loading={recent === null} />

      <SwapSheet
        open={swapTarget !== null}
        onOpenChange={(open) => {
          if (!open) setSwapTarget(null);
        }}
        currentExerciseId={swapExercise?.exerciseId ?? ""}
        currentName={swapExercise?.exerciseName ?? "exercise"}
        onPick={(candidate) => void pickSwap(candidate)}
      />
    </div>
  );
}
