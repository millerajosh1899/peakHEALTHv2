"use client";

import { Download, FileUp, Server, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { nowIso } from "@/lib/dates";
import { META_KEYS, setMeta } from "@/lib/meta";
import { buildV2Csv, v2CsvFilename } from "../logic/v2-csv-export";
import { buildV2Json, serialiseV2Json, v2JsonFilename } from "../logic/v2-json-export";
import { formatLabel, planImport } from "../logic/plan-import";
import { planRowCount, type ImportPlan, type ImportStrategy } from "../logic/types";
import { applyPlan, readExistingRows, readSnapshot, resetDatabase } from "../repo";
import { ImportReportView } from "./ImportReportView";

/** Shown in the export header so a backup can be traced to a build. */
const APP_VERSION = "0.1.0";

/** Trigger a client-side download without a server round-trip (static export). */
function download(filename: string, text: string, mime: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

interface Pending {
  fileName: string;
  /** Kept so the plan can be rebuilt if the strategy changes after picking. */
  text: string;
  plan: ImportPlan;
  /**
   * The strategy this plan was built with.
   *
   * The plan and the strategy must travel together: a `merge` plan has already
   * had rows it deemed duplicates filtered out, so applying it as a `replace`
   * would clear the database and then write only the remainder.
   */
  strategy: ImportStrategy;
}

/**
 * §7.9 Data Management.
 *
 * Export is two files with different jobs: the JSON backup is the complete,
 * restorable copy, and the CSV history is the readable one you can open in a
 * spreadsheet. Both round-trip, so either can be re-imported.
 *
 * Import is a two-step flow: choosing a file only builds a plan and shows the dry
 * run, so nothing is written until the user confirms what they saw.
 */
export function DataManagementSettings() {
  const { show } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [strategy, setStrategy] = useState<ImportStrategy>("merge");
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const fail = (title: string, error: unknown) => {
    show({
      title,
      description: error instanceof Error ? error.message : "Unknown error",
      tone: "error",
    });
  };

  const exportJson = async () => {
    setBusy(true);
    try {
      const snapshot = await readSnapshot();
      const exportedAt = nowIso();
      const file = buildV2Json(snapshot, { exportedAt, appVersion: APP_VERSION });
      download(v2JsonFilename(exportedAt), serialiseV2Json(file), "application/json");
      show({ title: "Backup downloaded" });
    } catch (error) {
      fail("Export failed", error);
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async () => {
    setBusy(true);
    try {
      const snapshot = await readSnapshot();
      download(v2CsvFilename(nowIso()), buildV2Csv(snapshot), "text/csv");
      show({ title: "History downloaded" });
    } catch (error) {
      fail("Export failed", error);
    } finally {
      setBusy(false);
    }
  };

  const chooseFile = async (file: File) => {
    setBusy(true);
    try {
      const text = await file.text();
      const existing = await readExistingRows();
      const result = planImport(text, existing, strategy);

      if (!result.ok) {
        setPending(null);
        show({ title: "Could not read that file", description: result.error, tone: "error" });
        return;
      }

      setPending({ fileName: file.name, text, plan: result.plan, strategy });
    } catch (error) {
      fail("Could not read that file", error);
    } finally {
      setBusy(false);
      // Allow re-picking the same file after a cancel.
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  /**
   * Changing the strategy after picking a file must rebuild the preview.
   *
   * Otherwise the shown counts describe a plan that will never be applied, and the
   * apply would use a strategy the plan was not built for.
   */
  const changeStrategy = async (next: ImportStrategy) => {
    setStrategy(next);
    if (!pending) return;

    setBusy(true);
    try {
      const existing = await readExistingRows();
      const result = planImport(pending.text, existing, next);

      if (!result.ok) {
        setPending(null);
        show({ title: "Could not read that file", description: result.error, tone: "error" });
        return;
      }

      setPending({ ...pending, plan: result.plan, strategy: next });
    } catch (error) {
      fail("Could not rebuild the preview", error);
    } finally {
      setBusy(false);
    }
  };

  const confirmImport = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      // Use the plan's own strategy, never the dropdown's current value.
      const result = await applyPlan(pending.plan, pending.strategy);
      show({
        title: "Import complete",
        description: `${result.written.toLocaleString()} rows written, ${result.prRecords.toLocaleString()} PR records rebuilt.`,
      });
      setPending(null);
    } catch (error) {
      fail("Import failed", error);
    } finally {
      setBusy(false);
    }
  };

  /**
   * Open the Server connection section (v3 Phase 4).
   *
   * `SettingsSection` opens the section whose id is remembered in `meta`, so
   * setting that id opens it, and the wrapper in `settings/page.tsx` gives us
   * something to scroll to even while the section is collapsed.
   */
  const openServerConnection = async () => {
    await setMeta(META_KEYS.lastSettingsSection, "server-connection");
    document
      .getElementById("server-connection-panel")
      ?.scrollIntoView({ block: "center" });
  };

  const wipe = async () => {
    setBusy(true);
    try {
      await resetDatabase();
      setPending(null);
      setConfirmingReset(false);
      show({ title: "All data deleted" });
    } catch (error) {
      fail("Could not delete data", error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <h3 className="text-sm font-medium">Export</h3>
        <p className="text-xs text-muted">
          Both files can be re-imported. The JSON backup is the complete copy; the CSV is the
          readable one.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void exportJson()} disabled={busy}>
            <Download aria-hidden className="h-4 w-4" />
            Backup (JSON)
          </Button>
          <Button variant="secondary" onClick={() => void exportCsv()} disabled={busy}>
            <Download aria-hidden className="h-4 w-4" />
            History (CSV)
          </Button>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-medium">Home server</h3>
        <p className="text-xs text-muted">
          Your server address, sign-in and sync status live in Settings → Server
          connection.
        </p>
        <Button variant="secondary" onClick={() => void openServerConnection()}>
          <Server aria-hidden className="h-4 w-4" />
          Open Server connection
        </Button>
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-medium">Import</h3>
        <p className="text-xs text-muted">
          Reads PeakHealth backups and legacy v1 exports, in JSON or CSV. Nothing is written
          until you confirm.
        </p>

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-48">
            <label
              className="mb-1 block text-xs font-medium text-muted"
              htmlFor="import-strategy"
            >
              When a row already exists
            </label>
            <select
              id="import-strategy"
              value={strategy}
              onChange={(event) => void changeStrategy(event.target.value as ImportStrategy)}
              className="min-h-12 w-full rounded-control border border-hairline bg-card px-3 text-sm text-fg"
            >
              <option value="merge">Keep mine (merge)</option>
              <option value="replace">Replace everything</option>
            </select>
          </div>

          <input
            ref={fileRef}
            id="import-file"
            type="file"
            accept=".json,.csv,application/json,text/csv"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void chooseFile(file);
            }}
          />
          <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
            <FileUp aria-hidden className="h-4 w-4" />
            Choose file
          </Button>
        </div>

        {strategy === "replace" && (
          <p className="rounded-control border border-danger/40 bg-raised p-3 text-xs text-danger">
            Replace deletes every workout, exercise and weigh-in already on this device before
            writing the file.
          </p>
        )}

        {pending && (
          <div className="space-y-3 pt-1">
            <p className="text-xs text-muted">
              {pending.fileName} — {formatLabel(pending.plan.format)},{" "}
              {pending.strategy === "replace" ? "replacing everything" : "merging"},{" "}
              <span className="tnum font-mono">
                {planRowCount(pending.plan).toLocaleString()}
              </span>{" "}
              rows to write
            </p>
            <ImportReportView report={pending.plan.report} />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void confirmImport()} disabled={busy}>
                {pending.strategy === "replace" ? "Replace my data" : "Import"}
              </Button>
              <Button variant="ghost" onClick={() => setPending(null)} disabled={busy}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </section>

      <section className="space-y-2 border-t border-hairline pt-4">
        <h3 className="text-sm font-medium text-danger">Delete all data</h3>
        <p className="text-xs text-muted">
          Erases every workout, exercise, gym and weigh-in on this device. Export a backup
          first — this cannot be undone.
        </p>

        {confirmingReset ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" onClick={() => void wipe()} disabled={busy}>
              Delete everything
            </Button>
            <Button variant="ghost" onClick={() => setConfirmingReset(false)} disabled={busy}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button
            variant="outline"
            className="text-danger"
            onClick={() => setConfirmingReset(true)}
            disabled={busy}
          >
            <Trash2 aria-hidden className="h-4 w-4" strokeWidth={1.5} />
            Delete all data
          </Button>
        )}
      </section>
    </div>
  );
}
