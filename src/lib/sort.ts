/**
 * AD-11: every dropdown and select list is sorted alphabetically,
 * case-insensitively, via `localeCompare`.
 *
 * The single documented exception is split-day order inside the split editor,
 * which follows the user's configured order. That path must NOT use these
 * helpers — it sorts by `position` instead.
 */

/** Case-insensitive, locale-aware, accent-tolerant string comparison. */
export function compareAlphabetical(a: string, b: string): number {
  return a.localeCompare(b, undefined, {
    sensitivity: "base",
    numeric: true,
  });
}

/** Sort a copy of `items` alphabetically by a derived string key. */
export function sortByName<T>(items: readonly T[], getName: (item: T) => string): T[] {
  return [...items].sort((a, b) => compareAlphabetical(getName(a), getName(b)));
}

/**
 * Sort a copy of `items` by a numeric key ascending, falling back to the name
 * for stable, predictable ordering.
 */
export function sortByNumber<T>(
  items: readonly T[],
  getNumber: (item: T) => number,
  getName?: (item: T) => string,
): T[] {
  return [...items].sort((a, b) => {
    const diff = getNumber(a) - getNumber(b);
    if (diff !== 0) return diff;
    if (!getName) return 0;
    return compareAlphabetical(getName(a), getName(b));
  });
}

/** Case-insensitive equality used for the "unique per user" name rules. */
export function nameEquals(a: string, b: string): boolean {
  return a.localeCompare(b, undefined, { sensitivity: "base" }) === 0;
}

/** Find an item whose name matches case-insensitively. */
export function findByName<T>(
  items: readonly T[],
  name: string,
  getName: (item: T) => string,
): T | undefined {
  return items.find((item) => nameEquals(getName(item), name));
}
