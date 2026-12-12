"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { ConfirmSheet, Sheet, SheetContent } from "@/components/ui/Sheet";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import { META_KEYS, clearSyncIssues, getMeta } from "@/lib/meta";
import type { ServerUser } from "@/lib/sync/apiTypes";
import {
  cancelMoveToAccount,
  confirmMoveToAccount,
  dismissServerSetupBanner,
  forgetServer,
  readConnectionStatus,
  saveServerUrl,
  signIn,
  signOut,
  testConnection,
  type ConnectionStatus,
  type ServerClientFactory,
  type TestConnectionResult,
} from "@/lib/sync/connection";
import { isAllowedServerUrl, type ApiErrorKind } from "@/lib/sync/serverClient";
import { useSync } from "@/lib/sync/useSync";

/** The brief's four Test-connection messages, plus an invalid address. */
function testMessage(result: TestConnectionResult): { text: string; good: boolean } {
  switch (result.kind) {
    case "ok":
      return { text: `Connected: peakHEALTH server version ${result.version}`, good: true };
    case "db_down":
      return { text: "Server reached but its database is down", good: false };
    case "unreachable":
      return {
        text: "Can't reach this address. Check it's typed correctly and the server is on.",
        good: false,
      };
    case "not_peakhealth":
      return { text: "This doesn't look like a peakHEALTH server", good: false };
    case "invalid_url":
      return {
        text: "Use an https:// address (http is only allowed for localhost)",
        good: false,
      };
  }
}

function signInFailure(error: ApiErrorKind): string {
  switch (error) {
    case "unauthorized":
      return "Wrong username or password.";
    case "rate_limited":
      return "Too many attempts. Wait a minute and try again.";
    case "offline":
    case "timeout":
      return "Can't reach that address. Check it's typed correctly and the server is on.";
    default:
      return "The server had a problem. Try again.";
  }
}

/**
 * §7.9 Server connection (v3 Phase 4).
 *
 * The address is typed here and kept on this device — the app never hard-codes
 * a host. Everything below is the section's own UI; the network work lives in
 * `lib/sync/connection.ts`, which takes a client factory so the component
 * tests can drive it with a fake.
 */
export function ServerConnectionSettings({
  createClient,
}: {
  /** Tests pass a fake client; the app omits this. */
  createClient?: ServerClientFactory;
} = {}) {
  const { show } = useToast();
  const sync = useSync();
  const status =
    useLiveQuery<ConnectionStatus>(() => readConnectionStatus(), []) ??
    ({ kind: "not_connected" } as const);
  const needsSetup = useLiveQuery(() => getMeta(META_KEYS.needsServerSetup), []) === "1";

  // `edited` is the user's typing; `savedUrl` is what `meta` holds. Keeping
  // them apart means signing in or forgetting never fights the input.
  const [edited, setEdited] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState<TestConnectionResult | null>(null);
  // `null` means "not typed yet": the signed-out username pre-fills it, and
  // deriving that keeps the pre-fill out of an effect (React 19 lint rule).
  const [username, setUsername] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [signInError, setSignInError] = useState<string | null>(null);
  const [moveUser, setMoveUser] = useState<ServerUser | null>(null);
  const [moveRows, setMoveRows] = useState(0);
  const [changeOpen, setChangeOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [erase, setErase] = useState(false);
  const [confirmEraseOpen, setConfirmEraseOpen] = useState(false);
  const [issuesOpen, setIssuesOpen] = useState(false);

  const savedUrl = status.kind === "not_connected" ? null : status.serverUrl;
  const user = status.kind === "signed_in" ? status.user : null;
  const signedIn = user !== null;
  const value = signedIn ? (savedUrl ?? "") : (edited ?? savedUrl ?? "");

  // A token that expired leaves `signed_out` behind: pre-fill the username.
  const prefill =
    status.kind === "signed_out" && status.user ? status.user.username : "";
  const usernameValue = username ?? prefill;

  const trimmed = value.trim();
  const validAddress = isAllowedServerUrl(trimmed);
  const showInvalid = trimmed.length > 0 && !validAddress;
  const canSignIn =
    validAddress && usernameValue.trim().length > 0 && password.length > 0 && !busy;

  const statusLine =
    status.kind === "not_connected"
      ? "Not connected (this device only)"
      : status.kind === "signed_out"
        ? `Signed out of ${status.serverUrl}`
        : `Connected to ${status.serverUrl}`;

  const fail = (title: string, error: unknown) => {
    show({
      title,
      description: error instanceof Error ? error.message : "Unknown error",
      tone: "error",
    });
  };

  const runTest = async () => {
    setBusy(true);
    setTest(null);
    try {
      setTest(await testConnection(trimmed, { createClient }));
    } catch (error) {
      fail("Could not test the connection", error);
    } finally {
      setBusy(false);
    }
  };

  const saveAddress = async () => {
    setBusy(true);
    try {
      const result = await saveServerUrl(trimmed);
      if (!result.ok) {
        setTest({ kind: "invalid_url" });
        return;
      }
      setEdited(null);
      show({ title: "Server address saved" });
    } finally {
      setBusy(false);
    }
  };

  const forget = async () => {
    setBusy(true);
    try {
      await forgetServer();
      setEdited(null);
      setTest(null);
      setSignInError(null);
      show({ title: "Server forgotten" });
    } catch (error) {
      fail("Could not forget the server", error);
    } finally {
      setBusy(false);
    }
  };

  const runSignIn = async () => {
    setBusy(true);
    setSignInError(null);
    try {
      const outcome = await signIn(
        { serverUrl: trimmed, username: usernameValue, password },
        { createClient },
      );

      if (outcome.kind === "failed") {
        setSignInError(signInFailure(outcome.error));
        return;
      }

      setPassword("");
      setEdited(null);

      if (outcome.kind === "confirm_move") {
        setMoveUser(outcome.user);
        setMoveRows(outcome.foreignRows);
        return;
      }

      show({ title: "Signed in", description: "Uploading this device's rows…" });
      void sync.syncNow();
    } finally {
      setBusy(false);
    }
  };

  const acceptMove = async () => {
    if (!moveUser) return;
    const account = moveUser;
    setMoveUser(null);
    setBusy(true);
    try {
      await confirmMoveToAccount(account);
      void sync.syncNow();
    } catch (error) {
      fail("Could not move the data", error);
    } finally {
      setBusy(false);
    }
  };

  const declineMove = async () => {
    setMoveUser(null);
    setBusy(true);
    try {
      await cancelMoveToAccount({ createClient });
      setUsername(null);
    } catch (error) {
      fail("Could not cancel the sign-in", error);
    } finally {
      setBusy(false);
    }
  };

  const changeAnyway = async () => {
    setBusy(true);
    try {
      // Keep the old address in the field so it can be edited (§7.9).
      setEdited(savedUrl);
      await signOut({ eraseData: false }, { createClient });
      setChangeOpen(false);
      setPassword("");
      setSignInError(null);
      show({ title: "Signed out", description: "Your data stays on this device." });
    } catch (error) {
      fail("Could not sign out", error);
    } finally {
      setBusy(false);
    }
  };

  const finishSignOut = async (eraseData: boolean) => {
    setBusy(true);
    try {
      await signOut({ eraseData }, { createClient });
      setSignOutOpen(false);
      setConfirmEraseOpen(false);
      setErase(false);
      setEdited(null);
      setPassword("");
      show({ title: eraseData ? "Signed out and data erased" : "Signed out" });
    } catch (error) {
      fail("Could not sign out", error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {needsSetup && (
        <div className="space-y-3 rounded-card border border-hairline bg-raised p-4">
          <p className="text-sm">
            Cloud sync has moved to your home server. Set up a server connection to
            reconnect.
          </p>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => void dismissServerSetupBanner()}
          >
            Dismiss
          </Button>
        </div>
      )}

      <p className="text-xs font-medium">{statusLine}</p>

      <Field
        label="Server address"
        htmlFor="server-url"
        hint="The address of your peakHEALTH home server"
      >
        <Input
          id="server-url"
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          placeholder="https://api.example.com"
          value={value}
          readOnly={signedIn}
          disabled={busy || signedIn}
          onChange={(event) => {
            setTest(null);
            setEdited(event.target.value);
          }}
        />
      </Field>

      {showInvalid && (
        <p role="alert" className="text-xs text-danger">
          Use an https:// address (http is only allowed for localhost)
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={busy || trimmed.length === 0}
          onClick={() => void runTest()}
        >
          Test connection
        </Button>

        {!signedIn && validAddress && trimmed !== (savedUrl ?? "") && (
          <Button variant="secondary" disabled={busy} onClick={() => void saveAddress()}>
            Save address
          </Button>
        )}

        {!signedIn && savedUrl && (
          <Button variant="ghost" disabled={busy} onClick={() => void forget()}>
            Forget server
          </Button>
        )}

        {signedIn && (
          <Button variant="secondary" disabled={busy} onClick={() => setChangeOpen(true)}>
            Change server
          </Button>
        )}
      </div>

      {test && (
        <p className={testMessage(test).good ? "text-xs text-success" : "text-xs text-danger"}>
          {testMessage(test).text}
        </p>
      )}

      {user ? (
        <div className="space-y-3">
          <div className="space-y-1">
            <p className="text-sm">
              Signed in as{" "}
              <strong className="font-medium">
                {user.displayName || user.username}
              </strong>
            </p>
            <p className="text-xs text-muted">{savedUrl}</p>
            <p className="text-xs text-muted">
              Last sync{" "}
              {sync.lastSyncAt ? new Date(sync.lastSyncAt).toLocaleString() : "never"}
              {" · "}
              <span className="tnum font-mono">{sync.pending}</span> waiting
              {" · "}
              {sync.issues.length} refused
            </p>
            <p className="text-xs text-muted">
              {sync.mode === "server" && sync.pending > 0
                ? `Uploading ${sync.pending} rows…`
                : "All synced"}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={busy || sync.status === "syncing"}
              onClick={() => void sync.syncNow()}
            >
              Sync now
            </Button>

            {sync.issues.length > 0 && (
              <Button variant="ghost" onClick={() => setIssuesOpen((open) => !open)}>
                {issuesOpen ? "Hide refused rows" : `Refused rows (${sync.issues.length})`}
              </Button>
            )}

            <Button
              variant="outline"
              className="text-danger"
              disabled={busy}
              onClick={() => setSignOutOpen(true)}
            >
              Sign out
            </Button>
          </div>

          {issuesOpen && sync.issues.length > 0 && (
            <div className="space-y-2 rounded-card border border-hairline p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium">Rows the server refused</p>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void clearSyncIssues()}
                >
                  Clear
                </Button>
              </div>
              <ul className="space-y-1">
                {sync.issues.map((issue) => (
                  <li
                    key={`${issue.table}-${issue.id}-${issue.at}`}
                    className="text-xs text-muted"
                  >
                    <span className="text-fg">{issue.table}</span> · {issue.reason} ·{" "}
                    {new Date(issue.at).toLocaleString()}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {status.kind === "signed_out" && (
            <p className="text-xs text-danger">Signed out — sign in again</p>
          )}

          <Field label="Username" htmlFor="server-username">
            <Input
              id="server-username"
              autoComplete="username"
              value={usernameValue}
              onChange={(event) => setUsername(event.target.value)}
            />
          </Field>

          <Field label="Password" htmlFor="server-password">
            <Input
              id="server-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>

          {signInError && (
            <p role="alert" className="text-xs text-danger">
              {signInError}
            </p>
          )}

          <Button disabled={!canSignIn} onClick={() => void runSignIn()}>
            Sign in
          </Button>
        </div>
      )}

      <Sheet open={changeOpen} onOpenChange={setChangeOpen}>
        <SheetContent title="Change server">
          <div className="space-y-4">
            <p className="text-sm text-muted">
              Changing servers signs you out of this one. Your data stays on this
              device and will be uploaded to the new server when you sign in.
            </p>

            {sync.pending > 0 && (
              <p className="rounded-control border border-danger/40 bg-raised p-3 text-xs text-danger">
                <span className="tnum font-mono">{sync.pending}</span> changes haven&apos;t
                synced to the current server yet.
              </p>
            )}

            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              {sync.pending > 0 && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void sync.syncNow()}
                >
                  Sync now
                </Button>
              )}
              <Button variant="ghost" disabled={busy} onClick={() => setChangeOpen(false)}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={() => void changeAnyway()}>
                Change anyway
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={signOutOpen} onOpenChange={setSignOutOpen}>
        <SheetContent title="Sign out">
          <div className="space-y-4">
            <p className="text-sm text-muted">
              Your data stays on this device and keeps syncing once you sign in again.
            </p>

            <div className="flex items-center justify-between gap-3">
              <label htmlFor="erase-data" className="text-sm">
                Also erase workout data on this device
              </label>
              <Switch
                id="erase-data"
                checked={erase}
                onCheckedChange={(checked) => setErase(checked)}
              />
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" disabled={busy} onClick={() => setSignOutOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => {
                  if (erase) {
                    setConfirmEraseOpen(true);
                    return;
                  }
                  void finishSignOut(false);
                }}
              >
                Sign out
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <ConfirmSheet
        open={confirmEraseOpen}
        onOpenChange={setConfirmEraseOpen}
        title="Erase everything?"
        message="This deletes every workout, exercise and weigh-in on this device. The server keeps its copy, but this device cannot show them again until it syncs."
        confirmLabel="Erase everything"
        onConfirm={() => void finishSignOut(true)}
      />

      <Sheet
        open={moveUser !== null}
        onOpenChange={(open) => {
          if (!open) void declineMove();
        }}
      >
        <SheetContent title="Move this device's data?">
          <div className="space-y-4">
            <p className="text-sm text-muted">
              This device has data from a different account. Move it to{" "}
              <strong className="text-fg">
                {moveUser?.displayName || moveUser?.username}
              </strong>
              ?
            </p>
            <p className="text-xs text-muted">
              <span className="tnum font-mono">{moveRows}</span> rows will be uploaded
              to that account.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button variant="ghost" disabled={busy} onClick={() => void declineMove()}>
                Cancel
              </Button>
              <Button disabled={busy} onClick={() => void acceptMove()}>
                Move data
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
