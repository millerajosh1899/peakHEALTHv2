"use client";

/**
 * §7 Phase 5: the Coach screen.
 *
 * One column: the daily check-in card, the conversation (oldest first) and the
 * question box. Every sentence is in `logic/conversation.ts`; every request goes
 * through `ServerClient`, whose factory is a prop so a test can pass a fake
 * (exactly like the Phase 4 Server connection section).
 */
import { useLiveQuery } from "dexie-react-hooks";
import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";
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
  buildConversation,
  buildHistory,
  newestDaily,
  syncWithin,
  type SessionTurn,
} from "../logic/conversation";
import { AskBox } from "./AskBox";
import { CoachThread } from "./CoachThread";
import { DailyCheckInCard } from "./DailyCheckInCard";

/** Tests pass a fake; the app uses the real client with `meta`'s token. */
export type CoachClientFactory = (baseUrl: string) => ServerClient;

/** The token is read from `meta` per request, so no address is hard-coded. */
const defaultClientFactory: CoachClientFactory = (baseUrl) =>
  createServerClient({ baseUrl, getToken: getAuthToken });

/** A loaded server feed, tagged with the address it came from. */
interface Feed {
  url: string;
  messages: CoachMessage[];
}

function FeedSkeleton() {
  return (
    <div aria-hidden className="mt-2 space-y-3">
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
  const [turns, setTurns] = useState<SessionTurn[]>([]);
  const [question, setQuestion] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<ApiErrorKind | null>(null);
  // Set when the server rejects the token: the screen becomes the connect state.
  const [signedOut, setSignedOut] = useState(false);

  const url = connection?.url ?? "";
  const connected =
    connection?.mode === "server" &&
    url.length > 0 &&
    (connection.token ?? "").length > 0 &&
    !signedOut;

  // The factory is a test seam, not state: reading it through a ref keeps it
  // out of the effect's dependencies, so an inline arrow cannot refetch in a loop.
  const factoryRef = useRef(createClient);
  useEffect(() => {
    factoryRef.current = createClient;
  }, [createClient]);

  // `GET /api/v1/coach/messages` once per mount and per address: it carries the
  // daily check-in and the recent questions.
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

  const ask = async () => {
    const text = question.trim();
    if (text.length === 0 || waiting || !url) return;

    setWaiting(true);
    setError(null);

    // The coach should see the latest sets, so sync first — but a slow or
    // failed sync must not hold the question back (§5).
    await syncWithin(syncNow, syncWaitMs);

    try {
      const response = await factoryRef.current(url).askCoach({
        question: text,
        history: buildHistory(turns),
      });
      setTurns((current) => [...current, { question: text, answer: response.answer }]);
      setQuestion("");
    } catch (failure) {
      if (failure instanceof ApiError && failure.kind === "unauthorized") {
        // The Phase 3 rule: the token is gone, so this is a signed-out screen.
        setSignedOut(true);
        return;
      }
      setError(failure instanceof ApiError ? failure.kind : "server");
    } finally {
      setWaiting(false);
    }
  };

  const messages = connected && feed?.url === url ? feed.messages : null;
  const daily = messages ? newestDaily(messages) : null;

  let body: React.ReactNode;
  if (!connection || (connected && messages === null)) {
    body = <FeedSkeleton />;
  } else if (!connected) {
    body = (
      <div className="mt-6">
        <EmptyState
          icon={MessageCircle}
          title={NOT_CONNECTED_MESSAGE}
          action={
            <Button asChild variant="secondary">
              <Link href="/settings/">Data Management</Link>
            </Button>
          }
        />
      </div>
    );
  } else {
    body = (
      <div className="space-y-4">
        {daily && <DailyCheckInCard message={daily} />}
        <CoachThread
          entries={buildConversation(messages ?? [], turns)}
          waiting={waiting}
        />
        <AskBox
          value={question}
          waiting={waiting}
          error={error}
          onChange={setQuestion}
          onAsk={() => void ask()}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-6">
      <h1 className="text-xl font-semibold tracking-tight">Coach</h1>
      {body}
      <p className="mt-6 text-xs text-muted">{COACH_FOOTNOTE}</p>
    </div>
  );
}
