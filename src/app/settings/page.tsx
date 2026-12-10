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
    <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-6">
      <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
      <p className="mt-1 text-sm text-muted">
        Your library is stored on this device. Nothing leaves it unless you turn on sync.
      </p>

      <div className="mt-6 space-y-3">
        <SettingsSection
          id="profile"
          icon={User}
          title="User Profile"
          description="Name, avatar, date of birth and gender"
        >
          <ProfileSettings />
        </SettingsSection>

        <SettingsSection
          id="appearance"
          icon={Palette}
          title="Appearance"
          description="Theme, accent color, menu orientation, weight unit and the Coach switch"
        >
          <AppearanceSettings />
        </SettingsSection>

        <SettingsSection
          id="exercises"
          icon={Dumbbell}
          title="Exercise Library"
          description="The movements you train, with equipment and muscle groups"
        >
          <ExerciseLibrarySettings />
        </SettingsSection>

        <SettingsSection
          id="splits"
          icon={CalendarDays}
          title="Workout Splits"
          description="Ordered training days and which split is active"
        >
          <SplitsSettings />
        </SettingsSection>

        <SettingsSection
          id="gyms"
          icon={MapPin}
          title="Gym Locations"
          description="Where you train, so PRs can be tracked per gym"
        >
          <GymLocationsSettings />
        </SettingsSection>

        <SettingsSection
          id="equipment"
          icon={Wrench}
          title="Equipment"
          description="What each gym has available"
        >
          <EquipmentSettings />
        </SettingsSection>

        <SettingsSection
          id="plates"
          icon={CircleDot}
          title="Weight Plates"
          description="The plates available for the plate calculator"
        >
          <PlatesSettings />
        </SettingsSection>

        <SettingsSection
          id="muscle-groups"
          icon={Activity}
          title="Muscle Groups"
          description="Used by exercises, split days and the distribution bars"
        >
          <MuscleGroupsSettings />
        </SettingsSection>

        <SettingsSection
          id="set-types"
          icon={Repeat}
          title="Rep Types"
          description="Set types and which ones count toward PRs"
        >
          <SetTypesSettings />
        </SettingsSection>

        <SettingsSection
          id="data-management"
          icon={Database}
          title="Data Management"
          description="Export a backup, import a history, or erase everything"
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
            description="Your home server, sign-in and sync status"
          >
            <ServerConnectionSettings />
          </SettingsSection>
        </div>
      </div>
    </div>
  );
}

