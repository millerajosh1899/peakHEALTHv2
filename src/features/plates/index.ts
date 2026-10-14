export type { Plate, WeightUnit } from "@/lib/db-types";
export * from "./repo";
// PlatesSettings is intentionally NOT re-exported: this barrel is imported by
// the live workout (for the calculator), and the settings screen must not ship
// with it. Settings imports `@/features/plates/components/PlatesSettings`.
export { PlateCalculatorSheet } from "./components/PlateCalculatorSheet";
export {
  computePlateTotal,
  computePlateWeight,
  countPlatesPerSide,
  emptyPlateConfig,
  solvePlates,
  withPlateCount,
  type PlateConfigLike,
  type PlateSolution,
} from "./logic/plate-math";
