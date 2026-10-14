/**
 * v2 CSV layout (§10.3).
 *
 * A v2 CSV is the same idea as v1 — one file, `SECTION` markers, a header row per
 * section — but it carries **every** table so it round-trips losslessly, and every
 * section repeats the base-row columns (`ID`, `User ID`, `Created At`,
 * `Updated At`) so timestamps survive.
 *
 * Human-readable names sit next to the ids they reference: a person can read the
 * file in a spreadsheet, and the importer prefers the id when it is present.
 */
export const V2_CSV_FIRST_LINE = "PEAKHEALTH EXPORT v2";

/** Every base row carries these four, so a section can be rebuilt verbatim. */
export const BASE_COLUMNS = ["ID", "User ID", "Created At", "Updated At"] as const;

export const SECTION_MARKERS = {
  profile: "PROFILE",
  gyms: "GYMS",
  muscleGroups: "MUSCLE GROUPS",
  equipment: "EQUIPMENT",
  setTypes: "REP TYPES",
  plates: "PLATES",
  exercises: "EXERCISE LIBRARY",
  splits: "SPLITS",
  splitDays: "SPLIT DAYS",
  bodyWeights: "BODY WEIGHT HISTORY",
  workoutLog: "WORKOUT LOG",
} as const;

/** Sections in the order they are written. */
export const SECTION_ORDER: Array<keyof typeof SECTION_MARKERS> = [
  "profile",
  "gyms",
  "muscleGroups",
  "equipment",
  "setTypes",
  "plates",
  "exercises",
  "splits",
  "splitDays",
  "bodyWeights",
  "workoutLog",
];

/** Section marker for the v1 body-weight section, reused as the v2 one. */
export const BODY_WEIGHT_MARKER = SECTION_MARKERS.bodyWeights;

/** Multi-value columns are joined with this, since it never appears in a name. */
export const LIST_SEPARATOR = "|";

export const SECTION_COLUMNS = {
  profile: ["Key", "Value"],
  gyms: [...BASE_COLUMNS, "Name"],
  muscleGroups: [...BASE_COLUMNS, "Name"],
  equipment: [...BASE_COLUMNS, "Name", "Gym IDs"],
  setTypes: [...BASE_COLUMNS, "Name", "Counts For PRs", "Sort Order"],
  plates: [...BASE_COLUMNS, "Weight", "Unit"],
  exercises: [
    ...BASE_COLUMNS,
    "Name",
    "Type",
    "Equipment",
    "Equipment ID",
    "Muscle Groups",
    "Muscle Group IDs",
    "Notes",
    "Plate Calc",
    "Bar Weight",
    "Plate Mode",
  ],
  splits: [...BASE_COLUMNS, "Name", "Is Active"],
  splitDays: [...BASE_COLUMNS, "Split ID", "Name", "Position", "Muscle Group IDs"],
  bodyWeights: [...BASE_COLUMNS, "Measured At", "Weight"],
  workoutLog: [
    "Workout ID",
    "Workout User ID",
    "Workout Created At",
    "Workout Updated At",
    "Date",
    "Started At",
    "Ended At",
    "Duration Seconds",
    "Paused Total Seconds",
    "Workout Title",
    "Status",
    "Focus",
    "Gym",
    "Gym ID",
    "Gym Other",
    "Split Day",
    "Split Day ID",
    "Workout Notes",
    "Exercise ID",
    "Exercise",
    "Exercise Type",
    "Workout Exercise ID",
    "Exercise Position",
    "Exercise Notes",
    "Set ID",
    "Set",
    "Set Type",
    "Set Type ID",
    "Weight",
    "Reps",
    "Time",
    "Distance",
    "Speed",
    "Completed",
    "Completed At",
    "Set Notes",
    "Plate Config",
  ],
} as const;
