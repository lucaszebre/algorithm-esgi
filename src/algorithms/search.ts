
/**
 * Search algorithms (Session 4).
 */
import type { Comparator } from '../types';

/**
 * Returns all items for which `predicate` returns true.
 *
 * The input is traversed once from left to right and is never modified.
 * Time complexity: O(n), where n is the number of items.
 * Space complexity: O(k), where k is the number of matching items.
 */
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
 * Finds the index of `target` in an already sorted array.
 *
 * The array must be sorted in the same order defined by `compare`.
 * If several items compare equal to the target, any matching index may be
 * returned. Returns -1 when the target is not present.
 *
 * Time complexity: O(log n); space complexity: O(1).
 *
 * @example
 * const compareNumbers = (a: number, b: number) => a - b;
 * binarySearch([1, 3, 5, 7], 5, compareNumbers); // 2
 */
export function binarySearch<T>(
  sortedItems: readonly T[],
  target: T,
  compare: Comparator<T>,
): number {
  let left = 0;
  let right = sortedItems.length - 1;

  while (left <= right) {
    const middle = left + Math.floor((right - left) / 2);
    const order = compare(sortedItems[middle], target);

    if (order === 0) return middle;
    if (order < 0) left = middle + 1;
    else right = middle - 1;
  }

  return -1;
}
