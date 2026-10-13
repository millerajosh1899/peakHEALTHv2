"use client";

import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { cn } from "@/lib/cn";

export interface Column<T> {
  key: string;
  label: string;
  align?: "left" | "right";
  /** Custom cell renderer; defaults to `String(row[key])`. */
  render?: (row: T) => ReactNode;
}

/**
 * §6: "Wide tables become stacked cards below `md`."
 *
 * One component does both layouts from the same column definitions, so a
 * dashboard never has to describe its data twice.
 */
export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  emptyTitle = "No rows",
  emptyDescription = "Try widening the date range or clearing a filter.",
  className,
}: {
  columns: Array<Column<T>>;
  rows: T[];
  getRowKey: (row: T, index: number) => string;
  emptyTitle?: string;
  emptyDescription?: string;
  className?: string;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState title={emptyTitle} description={emptyDescription} className={className} />
    );
  }

  const cell = (column: Column<T>, row: T) => {
    if (column.render) return column.render(row);
    const value = (row as Record<string, unknown>)[column.key];
    if (value === null || value === undefined) return "—";
    if (typeof value === "number") return String(value);
    return String(value);
  };

  return (
    <div className={className}>
      {/* md and up: a real table. */}
      <table className="hidden w-full text-sm md:table">
        <thead>
          <tr className="text-xs uppercase tracking-wider text-muted">
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  "whitespace-nowrap px-2 py-2 font-medium",
                  column.align === "right" ? "text-right" : "text-left",
                )}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {rows.map((row, index) => (
            <tr key={getRowKey(row, index)}>
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={cn(
                    "px-2 py-2",
                    column.align === "right"
                      ? "tnum text-right font-mono"
                      : "text-left",
                  )}
                >
                  {cell(column, row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Below md: one card per row. */}
      <ul className="space-y-2 md:hidden">
        {rows.map((row, index) => (
          <li
            key={getRowKey(row, index)}
            className="rounded-card border border-hairline p-3"
          >
            <dl className="space-y-1">
              {columns.map((column) => (
                <div key={column.key} className="flex items-baseline justify-between gap-3">
                  <dt className="text-xs text-muted">{column.label}</dt>
                  <dd
                    className={cn(
                      "min-w-0 text-right text-sm",
                      column.align === "right" && "tnum font-mono",
                    )}
                  >
                    {cell(column, row)}
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}
