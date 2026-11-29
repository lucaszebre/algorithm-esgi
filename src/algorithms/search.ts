/**
 * Search algorithms (Session 4).
 */
import type { Comparator } from '../types';

/** Returns every item matching `predicate`, scanning the array once (O(n)). */
export function linearSearch<T>(
  items: readonly T[],
  predicate: (item: T) => boolean,
): T[] {
  const matches: T[] = [];
  for (const item of items) {
    if (predicate(item)) matches.push(item);
  }
  return matches;
}

/**
 * Returns the index of `target` in a sorted array, or -1 (O(log n)).
 * The array must be sorted with the same comparator.
 */
export function binarySearch<T>(
  sortedItems: readonly T[],
  target: T,
  compare: Comparator<T>,
): number {
  let left = 0;
  let right = sortedItems.length - 1;

  while (left <= right) {
    const middle = Math.floor((left + right) / 2);
    const order = compare(sortedItems[middle], target);
    if (order === 0) return middle;
    if (order < 0) left = middle + 1;
    else right = middle - 1;
  }

  return -1;
}
