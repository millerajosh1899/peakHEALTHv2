"use client";

import { SettingsSection } from "@/components/ui/SettingsSection";
import { AppearanceSettings } from "@/features/appearance";
import { GymLocationsSettings } from "@/features/gyms";
import { MuscleGroupsSettings } from "@/features/muscle-groups";
import { PlatesSettings } from "@/features/plates";
import { SetTypesSettings } from "@/features/set-types";

/**
 * §7.9 Settings.
 *
 * Each subsection is a collapsible card, all collapsed by default, with the last
 * one opened remembered (see `SettingsSection`).
 *
 * Built so far: Appearance, Gym Locations, Muscle Groups, Weight Plates, Rep
 * Types. User Profile, Exercise Library, Workout Splits, Equipment and Data
 * Management follow in the next increment.
 */
export default function SettingsPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-6 pt-6">
      <h1 className="text-xl font-semibold tracking-tight">Settings</h1>
      <p className="mt-1 text-sm text-muted">
        Your library is stored on this device. Nothing leaves it unless you turn on sync.
      </p>

      <div className="mt-6 space-y-3">
        <SettingsSection
          id="appearance"
          title="Appearance"
          description="Theme, accent color, menu orientation and weight unit"
        >
          <AppearanceSettings />
        </SettingsSection>

        <SettingsSection
          id="gyms"
          title="Gym Locations"
          description="Where you train, so PRs can be tracked per gym"
        >
          <GymLocationsSettings />
        </SettingsSection>

        <SettingsSection
          id="muscle-groups"
          title="Muscle Groups"
          description="Used by exercises, split days and the distribution bars"
        >
          <MuscleGroupsSettings />
        </SettingsSection>

        <SettingsSection
          id="plates"
          title="Weight Plates"
          description="The plates available for the plate calculator"
        >
          <PlatesSettings />
        </SettingsSection>

        <SettingsSection
          id="set-types"
          title="Rep Types"
          description="Set types and which ones count toward PRs"
        >
          <SetTypesSettings />
        </SettingsSection>
      </div>

      <p className="mt-6 text-sm text-muted">
        Exercise Library, Workout Splits, Equipment, User Profile and Data Management
        arrive in the next increment.
      </p>
    </div>
  );
}
