export type { PrRecord } from "@/lib/db-types";
export * from "./repo";
export { usePrRecordsBySetId, useActiveRecordsForExercise } from "./usePrRecords";
export { PrBadge, prAlertText } from "./components/PrBadge";
export { PrSummary } from "./components/PrSummary";
export {
  buildBoard,
  compareSetFacts,
  dominates,
  isQualifyingSet,
  OVERALL_SCOPE,
  type PrSetFact,
} from "./logic/buildBoard";
export {
  activeRecords,
  buildBoardsForExercise,
  describeRecords,
  isActive,
  prLabels,
  recordsForSet,
  scopesForSets,
  type ScopedSetFact,
} from "./logic/boards";
