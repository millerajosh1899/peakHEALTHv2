"use client";

import dynamic from "next/dynamic";
import {
  Activity,
  CalendarDays,
  CircleDot,
  Database,
  Dumbbell,
  MapPin,
  Palette,
  Repeat,
  Server,
  User,
  Wrench,
} from "lucide-react";
import { SettingsSection } from "@/components/ui/SettingsSection";
import { Skeleton } from "@/components/ui/Skeleton";
import { AppearanceSettings } from "@/features/appearance";
// Direct component paths for the settings screens whose feature barrels are
// also imported by other routes — barrel re-exports would ship these screens
// (and their zod form schemas) in every route's first-load JS.
import { EquipmentSettings } from "@/features/equipment/components/EquipmentSettings";
import { ExerciseLibrarySettings } from "@/features/exercises";
import { GymLocationsSettings } from "@/features/gyms";
import { MuscleGroupsSettings } from "@/features/muscle-groups";
import { PlatesSettings } from "@/features/plates/components/PlatesSettings";
import { ProfileSettings } from "@/features/profile/components/ProfileSettings";
import { SetTypesSettings } from "@/features/set-types/components/SetTypesSettings";
import { ServerConnectionSettings } from "@/features/data-management/components/ServerConnectionSettings";
import { SplitsSettings } from "@/features/splits/components/SplitsSettings";

/**
 * Data Management carries the import/export machinery (papaparse + zod
 * validators) — several tens of KB that only matter when the user expands the
 * section. Load it on demand; the section is collapsed by default anyway.
 */
const DataManagementSettings = dynamic(
  () =>
    import("@/features/data-management/components/DataManagementSettings").then(
      (m) => m.DataManagementSettings,
    ),
  { loading: () => <Skeleton className="h-40 w-full" /> },
);

/**
 * §7.9 Settings.
 *
 * Each subsection is a collapsible card, all collapsed by default, with the last
 * one opened remembered (see `SettingsSection`). Sections follow the order in
 * the brief.
 */
export default function SettingsPage() {
  return (
    <div className="page">
      <h1 className="text-title font-medium">Settings</h1>
      <p className="mt-2 max-w-[560px] text-sm text-muted">
        Your library is stored on this device. Nothing leaves it unless you turn on sync.
      </p>

      <div className="mt-6 max-w-[720px] space-y-3">
        <SettingsSection
          id="profile"
          icon={User}
          title="Profile"
          description="Name and photo"
        >
          <ProfileSettings />
        </SettingsSection>

        <SettingsSection
          id="appearance"
          icon={Palette}
          title="Appearance"
          description="Theme, accent, menu"
        >
          <AppearanceSettings />
        </SettingsSection>

        <SettingsSection
          id="exercises"
          icon={Dumbbell}
          title="Exercise library"
          description="Movements you train"
        >
          <ExerciseLibrarySettings />
        </SettingsSection>

        <SettingsSection
          id="splits"
          icon={CalendarDays}
          title="Workout splits"
          description="Training days in order"
        >
          <SplitsSettings />
        </SettingsSection>

        <SettingsSection
          id="gyms"
          icon={MapPin}
          title="Gym locations"
          description="Where you train"
        >
          <GymLocationsSettings />
        </SettingsSection>

        <SettingsSection
          id="equipment"
          icon={Wrench}
          title="Equipment"
          description="What each gym has"
        >
          <EquipmentSettings />
        </SettingsSection>

        <SettingsSection
          id="plates"
          icon={CircleDot}
          title="Weight plates"
          description="Plates for the calculator"
        >
          <PlatesSettings />
        </SettingsSection>

        <SettingsSection
          id="muscle-groups"
          icon={Activity}
          title="Muscle groups"
          description="Used across the app"
        >
          <MuscleGroupsSettings />
        </SettingsSection>

        <SettingsSection
          id="set-types"
          icon={Repeat}
          title="Rep types"
          description="How a set is logged"
        >
          <SetTypesSettings />
        </SettingsSection>

        <SettingsSection
          id="data-management"
          icon={Database}
          title="Data management"
          description="Backup, import, erase"
        >
          <DataManagementSettings />
        </SettingsSection>

        {/* The wrapper exists even while the section is collapsed, so Data
            Management's "Open" button can scroll to it. */}
        <div id="server-connection-panel">
          <SettingsSection
            id="server-connection"
            icon={Server}
            title="Server connection"
            description="Home server and sync"
          >
            <ServerConnectionSettings />
          </SettingsSection>
        </div>
      </div>
    </div>
  );
}

