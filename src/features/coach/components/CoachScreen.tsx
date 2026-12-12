"use client";

/**
 * §7 Phase 5: the Coach screen.
 *
 * A focused active-session view: the Coach header, the conversation in progress,
 * and a sticky composer. Past conversations are behind the History drawer, never
 * dumped into the main view, and every request still goes through
 * `ServerClient`, whose factory is a prop so a test can pass a fake.
 */
import { useLiveQuery } from "dexie-react-hooks";
import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  SegmentedControl,
  type SegmentOption,
} from "@/components/ui/SegmentedControl";
import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";
import {
  PLANNER_BUSY_NOTICE,
  PlannerPanel,
  readLastRequest,
  writeLastRequest,
} from "@/features/planner";
import { planMinutesFromText, planSuggestionLabel } from "@/features/planner/logic/planIntent";
import {
  adoptAiActivity,
  beginAiActivity,
  endAiActivity,
  reconcileAiActivity,
  startAiStatusPolling,
  useAiActivity,
} from "@/lib/aiBusy";
import { getAuthToken, getServerUrl } from "@/lib/meta";
import type { CoachMessage } from "@/lib/sync/apiTypes";
import { getStorageMode } from "@/lib/sync/outbox";
import { syncNow as runSync } from "@/lib/sync/runtime";
import {
  ApiError,
  createServerClient,
  type ApiErrorKind,
  type ServerClient,
} from "@/lib/sync/serverClient";
import {
  COACH_FOOTNOTE,
  COACH_SYNC_WAIT_MS,
  NOT_CONNECTED_MESSAGE,
  buildHistory,
  historyItems,
  syncWithin,
  toSessionTurn,
  type ConversationItem,
  type SessionTurn,
} from "../logic/conversation";
import { AskBox } from "./AskBox";
import { CoachHeader } from "./CoachHeader";
import { CoachThread } from "./CoachThread";
import { HistoryDrawer } from "./HistoryDrawer";
import { ThinkingIndicator } from "./ThinkingIndicator";
import { WelcomeState } from "./WelcomeState";

/** Tests pass a fake; the app uses the real client with `meta`'s token. */
export type CoachClientFactory = (baseUrl: string) => ServerClient;

/** The token is read from `meta` per request, so no address is hard-coded. */
const defaultClientFactory: CoachClientFactory = (baseUrl) =>
  createServerClient({ baseUrl, getToken: getAuthToken });

/** P4.1: the two sub-tabs inside the Coach tab. */
type CoachTab = "coach" | "planner";

const COACH_TAB_OPTIONS: ReadonlyArray<SegmentOption<CoachTab>> = [
  { value: "coach", label: "Coach" },
  { value: "planner", label: "Planner" },
];

/** Remembers the last sub-tab for this session only (brief P4.1). */
const COACH_TAB_STORAGE_KEY = "peakhealth.coachTab";

/** A loaded server feed, tagged with the address it came from. */
interface Feed {
  url: string;
  messages: CoachMessage[];
}

function FeedSkeleton() {
  return (
    <div aria-hidden className="space-y-3">
      <SkeletonCard />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

export function CoachScreen({
  createClient = defaultClientFactory,
  syncNow = runSync,
  syncWaitMs = COACH_SYNC_WAIT_MS,
}: {
  /** Tests pass a fake client; the app omits this. */
  createClient?: CoachClientFactory;
  /** Tests pass a resolved promise instead of touching the network. */
  syncNow?: () => Promise<void>;
  /** Tests shorten the pre-ask wait; the brief's 10 s is the default. */
  syncWaitMs?: number;
} = {}) {
  // One query for the three `meta` values, so the screen never flashes the
  // connect state while the mode and the token resolve at different times.
  const connection = useLiveQuery(async () => {
    const [mode, url, token] = await Promise.all([
      getStorageMode(),
      getServerUrl(),
      getAuthToken(),
    ]);
    return { mode, url, token };
  }, []);

  const [feed, setFeed] = useState<Feed | null>(null);
  // The active session. `loaded` is the one history item opened from the
  // drawer, `turns` is what has been asked since it was opened.
  const [loaded, setLoaded] = useState<ConversationItem | null>(null);
  const [turns, setTurns] = useState<SessionTurn[]>([]);
  // Q&As that left the active view (New chat or a thread opened from History).
  // They stay in the History drawer, so clearing the view never loses one.
  const [archived, setArchived] = useState<SessionTurn[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [tab, setTab] = useState<CoachTab>("coach");
  const [question, setQuestion] = useState("");
  // The question that has been sent but has no answer yet, shown in the thread.
  const [pending, setPending] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<ApiErrorKind | null>(null);
  // Set when the server rejects the token: the screen becomes the connect state.
  const [signedOut, setSignedOut] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  /** P4.0: stops the `409 ai_busy` poll. */
  const stopPollRef = useRef<(() => void) | null>(null);

  const url = connection?.url ?? "";
  const connected =
    connection?.mode === "server" &&
    url.length > 0 &&
    (connection.token ?? "").length > 0 &&
    !signedOut;

  // P4.0: the one AI lock both sub-tabs obey.
  const activity = useAiActivity();
  const plannerBusy = activity !== null && activity.kind === "planner";

  // The factory is a test seam, not state: reading it through a ref keeps it
  // out of the effect's dependencies, so an inline arrow cannot refetch in a loop.
  const factoryRef = useRef(createClient);
  useEffect(() => {
    factoryRef.current = createClient;
  }, [createClient]);

  // P4.1: the `/coach?tab=planner` deep link, then this session's last sub-tab.
  // Read after mount (the route is prerendered) and applied in a microtask, so
  // the effect body itself never sets state.
  useEffect(() => {
    void Promise.resolve().then(() => {
      let wanted: string | null = null;
      let remembered: string | null = null;
      try {
        wanted = new URLSearchParams(window.location.search).get("tab");
        remembered = window.sessionStorage.getItem(COACH_TAB_STORAGE_KEY);
      } catch {
        // Storage or URL unreadable: stay on Coach.
      }
      if (wanted === "planner" || remembered === "planner") setTab("planner");
    });
  }, []);

  // P4.0: a stored activity survives a reload, so ask the server once on mount
  // and again when the app comes back to the foreground.
  useEffect(() => {
    if (!connected || !url) return;
    const probe = () => factoryRef.current(url).aiStatus();
    void reconcileAiActivity(probe);
    const onVisible = () => {
      if (document.visibilityState === "visible") void reconcileAiActivity(probe);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [connected, url]);

  // P4.0: stop polling when the screen goes away.
  useEffect(() => {
    return () => {
      stopPollRef.current?.();
      stopPollRef.current = null;
    };
  }, []);

  // `GET /api/v1/coach/messages` once per mount and per address: it carries the
  // past questions the History drawer lists.
  useEffect(() => {
    if (!connected || !url) return;
    let cancelled = false;

    void factoryRef
      .current(url)
      .coachMessages()
      .then((messages) => {
        if (!cancelled) setFeed({ url, messages });
      })
      .catch(() => {
        // An unreachable feed costs the history, not the question: asking is
        // what reports why the server is not answering (the brief's messages).
        if (!cancelled) setFeed({ url, messages: [] });
      });

    return () => {
      cancelled = true;
    };
  }, [connected, url]);

  /** P4.1: switch sub-tab and remember it for this session. */
  const selectTab = (next: CoachTab) => {
    setTab(next);
    try {
      window.sessionStorage.setItem(COACH_TAB_STORAGE_KEY, next);
    } catch {
      // A blocked sessionStorage only loses the remembered tab.
    }
  };

  // P5.3: "plan me 40 minutes" offers a chip. Picking it only opens the Planner
  // with the minutes chosen; nothing is sent to the coach or the planner.
  const planMinutes = useMemo(() => planMinutesFromText(question), [question]);

  const messages = connected && feed?.url === url ? feed.messages : null;
  const items = useMemo(
    () => historyItems(messages ?? [], [...archived, ...turns]),
    [messages, archived, turns],
  );
  const hasConversation = loaded !== null || turns.length > 0 || pending !== null;

  // Follow the conversation as answers land, so a long reply is not missed.
  // Never on first mount: that would scroll the welcome state past the header.
  useEffect(() => {
    if (turns.length === 0 && !waiting) return;
    const element = endRef.current;
    if (element && typeof element.scrollIntoView === "function") {
      element.scrollIntoView({ block: "end", behavior: "smooth" });
    }
  }, [turns.length, waiting]);

  const ask = async (raw: string) => {
    const text = raw.trim();
    // P4.0: while the Planner holds the server's AI lock, Coach cannot submit.
    if (text.length === 0 || waiting || !url || plannerBusy) return;

    // Sending must be visible immediately: the question moves into the thread
    // and the composer empties, rather than the draft sitting there through the
    // sync and the coach's several seconds of thinking.
    setQuestion("");
    setPending(text);
    setWaiting(true);
    setError(null);
    const requestKey = beginAiActivity("coach").requestKey;

    // The coach should see the latest sets, so sync first — but a slow or
    // failed sync must not hold the question back (§5).
    await syncWithin(syncNow, syncWaitMs);

    // A thread opened from History is context for the follow-up question.
    const loadedTurn = loaded ? toSessionTurn(loaded) : null;
    const history = buildHistory(loadedTurn ? [loadedTurn, ...turns] : turns);

    try {
      const response = await factoryRef.current(url).askCoach({
        question: text,
        history,
      });
      setTurns((current) => [
        ...current,
        {
          id: response.id,
          question: text,
          answer: response.answer,
          createdAt: response.createdAt,
        },
      ]);
      setPending(null);
    } catch (failure) {
      setPending(null);
      if (failure instanceof ApiError && failure.kind === "unauthorized") {
        // The Phase 3 rule: the token is gone, so this is a signed-out screen.
        setSignedOut(true);
        return;
      }
      // A failure costs no typing: the question goes back into the composer.
      setQuestion(text);
      if (failure instanceof ApiError && failure.kind === "ai_busy") {
        // The Planner holds the lock: adopt it and wait until the server says free.
        adoptAiActivity(failure.activeKind ?? "planner");
        stopPollRef.current?.();
        stopPollRef.current = startAiStatusPolling(() => factoryRef.current(url).aiStatus());
        setError(null);
        return;
      }
      setError(failure instanceof ApiError ? failure.kind : "server");
    } finally {
      endAiActivity(requestKey);
      setWaiting(false);
    }
  };

  const startNewChat = () => {
    // Disabled while an ask is in flight (see CoachHeader), so this never leaves
    // a pending question with nowhere to land.
    setArchived((current) => [...current, ...turns]);
    setLoaded(null);
    setTurns([]);
    setQuestion("");
    setError(null);
  };

  const openHistoryItem = (item: ConversationItem) => {
    // Loading a thread replaces the current context; this session's questions
    // move to the archive, so they stay listed in the drawer.
    setArchived((current) => [...current, ...turns]);
    setLoaded(item);
    setTurns([]);
    setQuestion("");
    setError(null);
    setHistoryOpen(false);
  };

  let body: React.ReactNode;
  if (!connection || (connected && messages === null)) {
    body = <FeedSkeleton />;
  } else if (!connected) {
    body = (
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
  } else {
    body = (
      <div className="space-y-4">
        {hasConversation && (
          <CoachThread loaded={loaded} turns={turns} pending={pending} />
        )}
        {waiting && <ThinkingIndicator />}
        {!hasConversation && !waiting && (
          <WelcomeState
            disabled={waiting}
            onPick={(prompt) => {
              setQuestion("");
              void ask(prompt);
            }}
          />
        )}
        <div ref={endRef} aria-hidden />
      </div>
    );
  }

  return (
    <div className="w-full">
      {/*
       * v5: the page runs to the app's full width, and the conversation keeps a
       * readable measure inside it instead of stretching a line across a desk.
       */}
      <div className="page pb-4">
        <div className="mx-auto w-full max-w-[760px]">
          <CoachHeader
            connected={connected}
            busy={waiting}
            historyCount={items.length}
            onNewChat={startNewChat}
            onOpenHistory={() => setHistoryOpen(true)}
          />
          <nav aria-label="Coach sections" className="pt-4">
            <SegmentedControl
              className="max-w-[320px]"
              options={COACH_TAB_OPTIONS}
              selected={tab}
              onSelect={selectTab}
            />
          </nav>
          <div className="pt-4">
            {tab === "coach" ? (
              body
            ) : (
              <PlannerPanel connected={connected} url={url} createClient={createClient} />
            )}
          </div>
          {tab === "coach" && (
            <p className="mt-6 text-xs text-muted">{COACH_FOOTNOTE}</p>
          )}
        </div>
      </div>

      {connected && tab === "coach" && (
        <AskBox
          value={question}
          waiting={waiting || plannerBusy}
          error={error}
          notice={plannerBusy ? PLANNER_BUSY_NOTICE : null}
          suggestion={
            planMinutes !== null && !waiting
              ? {
                  label: planSuggestionLabel(planMinutes),
                  onPick: () => {
                    writeLastRequest({ ...readLastRequest(), minutes: planMinutes });
                    selectTab("planner");
                  },
                }
              : null
          }
          onChange={setQuestion}
          onSend={() => void ask(question)}
        />
      )}

      <HistoryDrawer
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        items={items}
        onSelect={openHistoryItem}
      />
    </div>
  );
}
