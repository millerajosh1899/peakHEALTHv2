"use client";

import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { plateColor } from "@/lib/theme";
import type { WeightUnit } from "@/lib/db-types";
import { formatWeightValue } from "@/lib/units";

/** One plate denomination with a +/− counter, in the calculator (§7.3). */
export function PlateCounterRow({
  plate,
  count,
  unit,
  onChange,
}: {
  plate: number;
  count: number;
  unit: WeightUnit;
  onChange: (next: number) => void;
}) {
  return (
    <li className="flex items-center justify-between gap-3 rounded-card border border-hairline p-2">
      <span className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden
          className="h-4 w-4 shrink-0 rounded-full"
          style={{ backgroundColor: plateColor(plate) }}
        />
        <span className="tnum truncate font-mono text-sm">
          {formatWeightValue(plate, unit)} {unit}
        </span>
      </span>
      <div className="flex items-center gap-1">
        <Button
          size="icon"
          variant="ghost"
          aria-label={`Remove one ${plate} ${unit} plate`}
          disabled={count === 0}
          onClick={() => onChange(count - 1)}
        >
          <Minus aria-hidden className="h-4 w-4" />
        </Button>
        <span className="tnum w-8 text-center font-mono text-sm">{count}</span>
        <Button
          size="icon"
          variant="ghost"
          aria-label={`Add one ${plate} ${unit} plate`}
          onClick={() => onChange(count + 1)}
        >
          <Plus aria-hidden className="h-4 w-4" />
        </Button>
      </div>
    </li>
  );
}
