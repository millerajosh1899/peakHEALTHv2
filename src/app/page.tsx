"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Dumbbell } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, MetricLabel, MetricValue } from "@/components/ui/Card";
import { db } from "@/lib/db";

/**
 * Dashboard — Phase 1 placeholder.
 *
 * The real metric tiles, "Next up" split day and recent-workout cards arrive in
 * Phase 6. This screen exists now to prove the foundation end to end: the Dexie
 * seed ran, live queries update the UI, and the token layer themes everything.
 */
export default function DashboardPage() {
  const counts = useLiveQuery(async () => {
    const [gyms, equipment, muscleGroups, setTypes, plates] = await Promise.all([
      db.gyms.filter((row) => row.deleted_at === null).count(),
      db.equipment.filter((row) => row.deleted_at === null).count(),
      db.muscle_groups.filter((row) => row.deleted_at === null).count(),
      db.set_types.filter((row) => row.deleted_at === null).count(),
      db.plates.filter((row) => row.deleted_at === null).count(),
    ]);
    return { gyms, equipment, muscleGroups, setTypes, plates };
  }, []);

  const tiles = [
    { label: "Set types", value: counts?.setTypes },
    { label: "Muscle groups", value: counts?.muscleGroups },
    { label: "Equipment", value: counts?.equipment },
    { label: "Plates", value: counts?.plates },
    { label: "Gyms", value: counts?.gyms },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-6">
      <header className="mb-6 flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-card bg-accent-soft">
          <Dumbbell aria-hidden className="h-6 w-6 text-accent" />
        </span>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">PeakHealth</h1>
          <p className="text-sm text-muted">Local-first workout ledger</p>
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Local library seeded</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {tiles.map((tile) => (
              <div key={tile.label}>
                <MetricLabel>{tile.label}</MetricLabel>
                <MetricValue className="mt-1">
                  {tile.value === undefined ? "—" : tile.value}
                </MetricValue>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <p className="mt-4 text-sm text-muted">
        Dashboard tiles, workout logging and analytics are built in later phases.
      </p>
    </div>
  );
}

