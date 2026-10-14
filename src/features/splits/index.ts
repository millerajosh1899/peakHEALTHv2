export type { Split, SplitDay } from "@/lib/db-types";
export * from "./repo";
// No component re-exports: this barrel is imported by the dashboard and
// workout-start routes, and re-exporting `SplitsSettings` pulled zod (via
// SplitEditor's form schema) into their bundles. Settings imports
// `@/features/splits/components/SplitsSettings` directly.
