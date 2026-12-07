"use client";

import { CoachScreen } from "@/features/coach";

/**
 * §7 Phase 5: the Coach screen.
 *
 * The screen holds client state (the typed question, this session's Q&As), so
 * the route needs a client boundary; everything else lives in the feature.
 */
export default function CoachPage() {
  return <CoachScreen />;
}
