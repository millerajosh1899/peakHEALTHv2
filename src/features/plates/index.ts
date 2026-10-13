export type { Plate, WeightUnit } from "@/lib/db-types";
export * from "./repo";
export { PlatesSettings } from "./components/PlatesSettings";
export { PlateCalculatorSheet } from "./components/PlateCalculatorSheet";
export {
  computePlateTotal,
  computePlateWeight,
  countPlatesPerSide,
  emptyPlateConfig,
  smallestPlateStep,
  solvePlates,
  withPlateCount,
  type PlateConfigLike,
  type PlateSolution,
} from "./logic/plate-math";
