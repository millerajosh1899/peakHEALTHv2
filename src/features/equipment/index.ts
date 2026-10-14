export type { Equipment } from "@/lib/db-types";
export * from "./repo";
// No component re-exports: this barrel is imported by the live-workout route,
// and re-exporting the settings screen shipped it to routes that never render
// it. Settings imports `@/features/equipment/components/EquipmentSettings`
// directly.
