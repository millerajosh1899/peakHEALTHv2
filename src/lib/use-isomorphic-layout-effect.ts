"use client";

import { useEffect, useLayoutEffect } from "react";

/**
 * `useLayoutEffect` runs before paint on the client, which is what lets the
 * theme be applied without a visible flash. React warns when it is called
 * during server rendering, so fall back to `useEffect` there.
 */
export const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;
